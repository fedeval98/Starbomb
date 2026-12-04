import { REAGENTS } from './recipes.js'

/**
 * Probabilidad real de subir 1 punto de profesión en WoW Vanilla / Forever.
 * - Naranja (skill < yellow): 100%
 * - Amarillo/Verde (yellow <= skill < gray): (gray - skill) / (gray - yellow)
 * - Gris (skill >= gray): 0%
 */
export function skillUpProbability(recipe, currentSkill) {
  if (currentSkill < recipe.orange || currentSkill >= recipe.gray) return 0
  if (currentSkill < recipe.yellow) return 1
  const span = Math.max(1, recipe.gray - recipe.yellow)
  return Math.max(0.05, (recipe.gray - currentSkill) / span)
}

export function getSkillColor(recipe, currentSkill) {
  if (currentSkill < recipe.orange) return 'locked'
  if (currentSkill < recipe.yellow) return 'orange'
  if (currentSkill < recipe.green) return 'yellow'
  if (currentSkill < recipe.gray) return 'green'
  return 'gray'
}

export function getReagentPrice(itemId, priceMap = {}) {
  const meta = REAGENTS[itemId]
  if (meta?.vendor) return meta.defaultPrice
  const live = priceMap[itemId] ?? priceMap[String(itemId)]
  if (typeof live === 'number' && Number.isFinite(live) && live > 0) {
    return live
  }
  return meta?.defaultPrice || 100
}

export function computeRecipeCraftCost(recipe, priceMap = {}) {
  let grossCopper = 0
  let vendorMatsCopper = 0
  let ahMatsCopper = 0
  let farmableUnits = 0

  for (const [itemId, qty] of recipe.mats) {
    const meta = REAGENTS[itemId]
    const cost = getReagentPrice(itemId, priceMap) * qty
    grossCopper += cost
    if (meta?.vendor) {
      vendorMatsCopper += cost
    } else {
      ahMatsCopper += cost
      farmableUnits += qty
    }
  }

  const vendorSell = recipe.vendorSell || 0
  const netCopper = Math.max(0, grossCopper - vendorSell)
  return { grossCopper, vendorMatsCopper, ahMatsCopper, vendorSell, netCopper, farmableUnits }
}

/**
 * Motor estilo Mastercraft con 3 rutas claras:
 * - 'ah_cheapest' (Subasta AH): minimiza el oro neto esperado comprando en la Subasta EU-RP.
 * - 'resource_efficient' (Más eficiente / Farmeo): minimiza unidades de materiales farmeables
 *   consumidos por punto de habilidad (priorizando recetas naranjas / alta probabilidad y sin
 *   depender del precio de la subasta).
 * - 'fishing_only' (Solo Pesca · Cocina 1–300): filtra únicamente recetas a base de pescado
 *   para subir Cocina 1–300 pescando sin gastar oro en carne ni subasta.
 */
export function optimizeProfessionRoute(
  profession,
  { fromSkill = 1, toSkill = 300, mode = 'ah_cheapest', priceMap = {} } = {},
) {
  const normalizedMode =
    mode === 'fishing_only'
      ? 'fishing_only'
      : mode === 'resource_efficient' || mode === 'self_found'
        ? 'resource_efficient'
        : 'ah_cheapest'

  const start = Math.max(1, Math.min(299, Number(fromSkill) || 1))
  const end = Math.max(start + 1, Math.min(300, Number(toSkill) || 300))

  const baseRecipes = profession.recipes || []
  const allRecipes =
    normalizedMode === 'fishing_only' ? baseRecipes.filter((r) => r.fish) : baseRecipes
  const rawSteps = []

  for (let skill = start; skill < end; skill++) {
    const candidates = []

    for (const recipe of allRecipes) {
      const prob = skillUpProbability(recipe, skill)
      if (prob <= 0) continue

      const {
        grossCopper,
        vendorMatsCopper,
        ahMatsCopper,
        vendorSell,
        netCopper,
        farmableUnits,
      } = computeRecipeCraftCost(recipe, priceMap)

      const expectedCrafts = 1 / prob
      const costPerPoint = Math.round(netCopper * expectedCrafts)
      const farmablePerPoint = farmableUnits * expectedCrafts
      const color = getSkillColor(recipe, skill)

      let score
      if (normalizedMode === 'resource_efficient' || normalizedMode === 'fishing_only') {
        // Minimiza materiales/peces farmeables consumidos por punto de skill;
        // desempata favoreciendo mayor probabilidad de subida (naranja > amarillo > verde),
        // recetas accesibles y sin ingredientes extra de vendedor cuando empatan.
        const colorTieBreaker = color === 'orange' ? 1 : color === 'yellow' ? 1.08 : 1.25
        const dropPenalty = recipe.source === 'drop' ? 1.35 : 1
        score = farmablePerPoint * colorTieBreaker * dropPenalty + vendorMatsCopper * 0.0001
      } else {
        // Minimiza oro neto esperado en la Subasta EU-RP
        score = netCopper * expectedCrafts + expectedCrafts * 0.01
      }

      candidates.push({
        recipe,
        prob,
        expectedCrafts,
        grossCopper,
        vendorMatsCopper,
        ahMatsCopper,
        vendorSell,
        netCopper,
        farmableUnits,
        costPerPoint,
        farmablePerPoint,
        score,
        color,
      })
    }

    if (candidates.length === 0) continue
    candidates.sort((a, b) => a.score - b.score)

    const best = candidates[0]
    const alternatives = candidates.slice(1, 3).map((c) => ({
      id: c.recipe.id,
      name: c.recipe.name,
      spellId: c.recipe.spellId || null,
      craftedItemId: c.recipe.craftedItemId || null,
      craftedItemName: c.recipe.craftedItemName || '',
      craftedQuality: c.recipe.craftedQuality || null,
      craftedIcon: c.recipe.craftedIcon || '',
      costPerPoint: c.costPerPoint,
      farmablePerPoint: Number(c.farmablePerPoint.toFixed(1)),
      color: c.color,
      source: c.recipe.source,
    }))

    rawSteps.push({
      skill,
      ...best,
      alternatives,
    })
  }

  // Agrupar niveles consecutivos con la misma receta en un paso del Skill Road
  const steps = []
  for (const point of rawSteps) {
    const prev = steps[steps.length - 1]
    if (prev && prev.recipe.id === point.recipe.id) {
      prev.toSkill = point.skill + 1
      prev.points += 1
      prev.expectedCraftsRaw += point.expectedCrafts
      prev.endColor = point.color
    } else {
      steps.push({
        id: `${point.recipe.id}-${point.skill}`,
        recipe: point.recipe,
        fromSkill: point.skill,
        toSkill: point.skill + 1,
        points: 1,
        expectedCraftsRaw: point.expectedCrafts,
        startColor: point.color,
        endColor: point.color,
        unitNetCopper: point.netCopper,
        unitGrossCopper: point.grossCopper,
        unitVendorMatsCopper: point.vendorMatsCopper,
        unitAhMatsCopper: point.ahMatsCopper,
        unitFarmableUnits: point.farmableUnits,
        alternatives: point.alternatives,
      })
    }
  }

  // Consolidar crafts enteros + totales de oro y materiales + lista de compras
  const shoppingMap = new Map()
  let totalGrossCopper = 0
  let totalNetCopper = 0
  let totalVendorCopper = 0
  let totalAhCopper = 0
  let totalFarmableUnits = 0
  let totalCrafts = 0

  for (const step of steps) {
    step.crafts = Math.max(step.points, Math.ceil(step.expectedCraftsRaw))
    step.totalGrossCopper = step.crafts * step.unitGrossCopper
    step.totalNetCopper = step.crafts * step.unitNetCopper
    step.totalVendorCopper = step.crafts * step.unitVendorMatsCopper
    step.totalFarmableUnits = step.crafts * step.unitFarmableUnits

    totalGrossCopper += step.totalGrossCopper
    totalNetCopper += step.totalNetCopper
    totalVendorCopper += step.totalVendorCopper
    totalAhCopper += step.crafts * step.unitAhMatsCopper
    totalFarmableUnits += step.totalFarmableUnits
    totalCrafts += step.crafts

    for (const [itemId, qty] of step.recipe.mats) {
      const totalQty = qty * step.crafts
      const prev = shoppingMap.get(itemId)
      if (prev) {
        prev.qty += totalQty
      } else {
        const meta = REAGENTS[itemId] || { id: itemId, name: `Ítem #${itemId}`, vendor: false }
        const unitPrice = getReagentPrice(itemId, priceMap)
        shoppingMap.set(itemId, {
          itemId,
          name: meta.name,
          vendor: Boolean(meta.vendor),
          unitPrice,
          qty: totalQty,
        })
      }
    }
  }

  const shoppingList = Array.from(shoppingMap.values())
    .map((item) => ({
      ...item,
      totalCopper: item.qty * item.unitPrice,
    }))
    .sort((a, b) => Number(a.vendor) - Number(b.vendor) || b.totalCopper - a.totalCopper)

  return {
    fromSkill: start,
    toSkill: end,
    mode: normalizedMode,
    steps,
    shoppingList,
    totalGrossCopper,
    totalNetCopper,
    totalVendorCopper,
    totalAhCopper,
    totalFarmableUnits,
    totalCrafts,
  }
}

export function formatWowGold(copperInput) {
  const total = Math.max(0, Math.round(Number(copperInput) || 0))
  const gold = Math.floor(total / 10000)
  const silver = Math.floor((total % 10000) / 100)
  const copper = total % 100
  const parts = []
  if (gold > 0) parts.push(`${gold}o`)
  if (silver > 0 || gold > 0) parts.push(`${silver}p`)
  if (gold === 0 && (copper > 0 || parts.length === 0)) parts.push(`${copper}c`)
  return parts.join(' ')
}
