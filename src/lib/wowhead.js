// Utilidades para vincular ítems y profesiones de WoW: Forever con Wowhead en español + íconos oficiales

const WOW_ICON_BASE = 'https://wow.zamimg.com/images/wow/icons/medium'

export const PROFESSION_META = {
  alchemy: { id: 'alchemy', name: 'Alquimia', icon: `${WOW_ICON_BASE}/trade_alchemy.jpg`, guideId: 'alchemy' },
  blacksmithing: { id: 'blacksmithing', name: 'Herrería', icon: `${WOW_ICON_BASE}/trade_blacksmithing.jpg`, guideId: 'blacksmithing' },
  engineering: { id: 'engineering', name: 'Ingeniería', icon: `${WOW_ICON_BASE}/trade_engineering.jpg`, guideId: 'engineering' },
  enchanting: { id: 'enchanting', name: 'Encantamiento', icon: `${WOW_ICON_BASE}/trade_engraving.jpg`, guideId: 'enchanting' },
  tailoring: { id: 'tailoring', name: 'Sastrería', icon: `${WOW_ICON_BASE}/trade_tailoring.jpg`, guideId: 'tailoring' },
  leatherworking: { id: 'leatherworking', name: 'Peletería', icon: `${WOW_ICON_BASE}/trade_leatherworking.jpg`, guideId: 'leatherworking' },
  herbalism: { id: 'herbalism', name: 'Herboristería', icon: `${WOW_ICON_BASE}/trade_herbalism.jpg`, guideId: 'herbalism' },
  mining: { id: 'mining', name: 'Minería', icon: `${WOW_ICON_BASE}/trade_mining.jpg`, guideId: 'mining' },
  skinning: { id: 'skinning', name: 'Desuello', icon: `${WOW_ICON_BASE}/inv_misc_pelt_wolf_01.jpg`, guideId: 'skinning' },
  cooking: { id: 'cooking', name: 'Cocina', icon: `${WOW_ICON_BASE}/inv_misc_food_15.jpg`, guideId: 'cooking' },
  firstaid: { id: 'firstaid', name: 'Primeros Auxilios', icon: `${WOW_ICON_BASE}/spell_holy_sealofsacrifice.jpg`, guideId: 'firstaid' },
  fishing: { id: 'fishing', name: 'Pesca', icon: `${WOW_ICON_BASE}/trade_fishing.jpg`, guideId: '' },
}

const PROFESSION_LOOKUP = new Map([
  ['alchemy', PROFESSION_META.alchemy],
  ['alquimia', PROFESSION_META.alchemy],
  ['blacksmithing', PROFESSION_META.blacksmithing],
  ['herreria', PROFESSION_META.blacksmithing],
  ['engineering', PROFESSION_META.engineering],
  ['ingenieria', PROFESSION_META.engineering],
  ['enchanting', PROFESSION_META.enchanting],
  ['encantamiento', PROFESSION_META.enchanting],
  ['tailoring', PROFESSION_META.tailoring],
  ['sastreria', PROFESSION_META.tailoring],
  ['leatherworking', PROFESSION_META.leatherworking],
  ['peleteria', PROFESSION_META.leatherworking],
  ['herbalism', PROFESSION_META.herbalism],
  ['herboristeria', PROFESSION_META.herbalism],
  ['mining', PROFESSION_META.mining],
  ['mineria', PROFESSION_META.mining],
  ['skinning', PROFESSION_META.skinning],
  ['desuello', PROFESSION_META.skinning],
  ['cooking', PROFESSION_META.cooking],
  ['cocina', PROFESSION_META.cooking],
  ['firstaid', PROFESSION_META.firstaid],
  ['first aid', PROFESSION_META.firstaid],
  ['primeros auxilios', PROFESSION_META.firstaid],
  ['fishing', PROFESSION_META.fishing],
  ['pesca', PROFESSION_META.fishing],
])

function normalizeKey(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

export function getProfessionMeta(idOrName) {
  return PROFESSION_LOOKUP.get(normalizeKey(idOrName)) || null
}

export function getProfessionIconUrl(idOrName) {
  return getProfessionMeta(idOrName)?.icon || ''
}

function parseProfessionPills(text) {
  const parts = String(text || '')
    .split(/\s*·\s*|\s*\|\s*/)
    .map((p) => p.trim())
    .filter(Boolean)

  const pills = []
  for (const part of parts) {
    // Soporta "Minería 220/300", "Herrería 205 → 214 (+9) [214/225]", "Aprendió Alquimia (15/75)"
    const cleaned = part.replace(/^Aprendi[oó]\s+/i, '')
    let matchedMeta = null
    for (const [alias, meta] of PROFESSION_LOOKUP.entries()) {
      const normalizedPart = normalizeKey(cleaned)
      if (normalizedPart === alias || normalizedPart.startsWith(`${alias} `)) {
        matchedMeta = meta
        break
      }
    }
    if (!matchedMeta) continue

    const skillMatch = part.match(/(\d{1,3})\s*\/\s*\d{2,3}/) || part.match(/→\s*(\d{1,3})/)
    const currentSkill = skillMatch ? Number.parseInt(skillMatch[1], 10) : 1
    pills.push({
      id: matchedMeta.id,
      name: matchedMeta.name,
      icon: matchedMeta.icon,
      guideId: matchedMeta.guideId,
      currentSkill: Math.max(1, Math.min(299, currentSkill)),
      text: part,
    })
  }
  return pills
}

export function wowheadItemUrl(itemId) {
  const id = Number(itemId)
  if (!Number.isFinite(id) || id <= 0) return ''
  return `https://www.wowhead.com/forever/es/item=${id}`
}

export function wowheadSpellUrl(spellId) {
  const id = Number(spellId)
  if (!Number.isFinite(id) || id <= 0) return ''
  return `https://www.wowhead.com/forever/es/spell=${id}`
}

export function wowheadNpcUrl(npcId) {
  const id = Number(npcId)
  if (!Number.isFinite(id) || id <= 0) return ''
  return `https://www.wowhead.com/forever/es/npc=${id}`
}

export function wowheadRecipeUrl(recipe) {
  if (!recipe) return ''
  if (recipe.spellId) return wowheadSpellUrl(recipe.spellId)
  if (recipe.craftedItemId) return wowheadItemUrl(recipe.craftedItemId)
  return wowheadSearchUrl(recipe.name)
}

export function wowItemIconUrl(iconName) {
  const clean = String(iconName || '').trim().toLowerCase()
  if (!clean) return ''
  return `https://wow.zamimg.com/images/wow/icons/small/${clean}.jpg`
}

export function wowheadSearchUrl(name) {
  const q = String(name || '').trim()
  if (!q) return 'https://www.wowhead.com/forever/es'
  return `https://www.wowhead.com/forever/es/search?q=${encodeURIComponent(q)}`
}

export function wowQualityClass(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY') return 'text-[#ff9c38] hover:text-[#ffc17a]'
  if (q === 'EPIC') return 'text-[#c984ff] hover:text-[#dfb5ff]'
  if (q === 'RARE') return 'text-[#4fb2ff] hover:text-[#86cbff]'
  if (q === 'UNCOMMON') return 'text-[#4ade80] hover:text-[#86efac]'
  return 'text-[#ebd074] hover:text-[#fff1b8]'
}

/**
 * Divide un texto de Crónica con tokens estructurados `[[item:ID|QUALITY|Nombre]]`
 * en segmentos seguros (sin v-html) para renderizar links clicables a Wowhead Forever.
 */
export function parseChronicleSegments(text) {
  const input = String(text || '')
  if (!input) return []

  const tokenRx = /\[\[item:(\d+)\|([A-Z_]*)\|([^\]]+)\]\]/g
  const segments = []
  let lastIndex = 0
  let match

  while ((match = tokenRx.exec(input)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: input.slice(lastIndex, match.index) })
    }
    const itemId = Number(match[1])
    const quality = match[2] || 'RARE'
    const name = match[3]
    segments.push({
      type: 'item',
      itemId,
      quality,
      name,
      url: wowheadItemUrl(itemId),
    })
    lastIndex = match.index + match[0].length
  }

  if (lastIndex < input.length) {
    segments.push({ type: 'text', text: input.slice(lastIndex) })
  }

  return segments
}

export function wowQualityPillClass(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY')
    return 'border-[#ff9c38]/40 bg-[#ff9c38]/10 text-[#ff9c38] hover:border-[#ff9c38]/75 hover:bg-[#ff9c38]/18'
  if (q === 'EPIC')
    return 'border-[#c984ff]/40 bg-[#c984ff]/10 text-[#d39bff] hover:border-[#c984ff]/75 hover:bg-[#c984ff]/18'
  if (q === 'RARE')
    return 'border-[#4fb2ff]/40 bg-[#4fb2ff]/10 text-[#66beff] hover:border-[#4fb2ff]/75 hover:bg-[#4fb2ff]/18'
  if (q === 'UNCOMMON')
    return 'border-[#4ade80]/40 bg-[#4ade80]/10 text-[#67e896] hover:border-[#4ade80]/75 hover:bg-[#4ade80]/18'
  if (q === 'POOR')
    return 'border-slate-500/35 bg-slate-500/10 text-slate-400 hover:border-slate-400/60'
  return 'border-[#d4af37]/40 bg-[#d4af37]/10 text-[#ebd074] hover:border-[#ebd074]/75'
}

export function wowQualityLabelEs(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY') return 'Legendario'
  if (q === 'EPIC') return 'Épico'
  if (q === 'RARE') return 'Raro'
  if (q === 'UNCOMMON') return 'Poco común'
  if (q === 'POOR') return 'Pobre'
  return 'Común'
}

export function wowQualitySlotClass(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY')
    return 'border-[#ff9c38]/55 bg-[#ff9c38]/[0.07] hover:border-[#ff9c38]/90'
  if (q === 'EPIC')
    return 'border-[#c984ff]/50 bg-[#c984ff]/[0.07] hover:border-[#c984ff]/85'
  if (q === 'RARE')
    return 'border-[#4fb2ff]/45 bg-[#4fb2ff]/[0.07] hover:border-[#4fb2ff]/85'
  if (q === 'UNCOMMON')
    return 'border-[#4ade80]/40 bg-[#4ade80]/[0.06] hover:border-[#4ade80]/80'
  if (q === 'POOR')
    return 'border-slate-500/30 bg-slate-500/[0.05] hover:border-slate-400/55'
  return 'border-white/15 bg-[#0b1020]/75 hover:border-[#d4af37]/50'
}

export function wowClassColorClass(className) {
  const k = normalizeKey(className)
  if (k.includes('palad')) return 'text-[#f48cba]'
  if (k.includes('guerr')) return 'text-[#c69b6d]'
  if (k.includes('cazad')) return 'text-[#aad372]'
  if (k.includes('picar')) return 'text-[#fff468]'
  if (k.includes('sacer')) return 'text-[#f0f4ff]'
  if (k.includes('chaman')) return 'text-[#3aa0ff]'
  if (k.includes('mago')) return 'text-[#5cd1ff]'
  if (k.includes('bruj')) return 'text-[#b38cff]'
  if (k.includes('druid')) return 'text-[#ff8a3d]'
  return 'text-[#e6e0d2]'
}

export function normalizeCharacterSlug(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function characterSheetPath(nameOrKey) {
  const key = normalizeCharacterSlug(nameOrKey)
  if (!key) return '/miembros'
  return `/personaje/${encodeURIComponent(key)}`
}

export const WOW_EQUIP_LEFT_SLOTS = [
  { key: 'HEAD', label: 'Cabeza' },
  { key: 'NECK', label: 'Cuello' },
  { key: 'SHOULDER', label: 'Hombros' },
  { key: 'BACK', label: 'Espalda' },
  { key: 'CHEST', label: 'Pecho' },
  { key: 'WRIST', label: 'Muñecas' },
  { key: 'HANDS', label: 'Manos' },
  { key: 'WAIST', label: 'Cintura' },
]

export const WOW_EQUIP_RIGHT_SLOTS = [
  { key: 'LEGS', label: 'Piernas' },
  { key: 'FEET', label: 'Pies' },
  { key: 'FINGER_1', label: 'Dedo 1' },
  { key: 'FINGER_2', label: 'Dedo 2' },
  { key: 'TRINKET_1', label: 'Abalorio 1' },
  { key: 'TRINKET_2', label: 'Abalorio 2' },
]

export const WOW_EQUIP_WEAPON_SLOTS = [
  { key: 'MAIN_HAND', label: 'Mano principal' },
  { key: 'OFF_HAND', label: 'Mano secundaria' },
  { key: 'RANGED', label: 'A distancia / Reliquia' },
]

/**
 * Divide una crónica en bloques/líneas legibles (soporta saltos de línea y separadores ` — `).
 * Detecta prefijos como "Profesiones destacadas:", "Avance de profesiones:", "Equipo notable:",
 * "Mejoró su equipo:" para renderizarlos con etiqueta visual clara y buena jerarquía.
 */
export function parseChronicleBlocks(text) {
  const raw = String(text || '').trim()
  if (!raw) return []

  const rawLines = raw
    .split(/\r?\n|\s+—\s+/)
    .map((l) => l.replace(/^[•\-*]\s*/, '').trim())
    .filter(Boolean)

  const labelRx =
    /^(Profesiones destacadas|Avance de profesiones|Equipo notable|Mejoró su equipo|Progreso|Nivel)\s*:\s*(.*)$/i

  return rawLines.map((line) => {
    const m = line.match(labelRx)
    if (m) {
      const label = m[1]
      const rest = m[2].trim()
      const isProfLabel = /profesi/i.test(label)
      const professions = isProfLabel ? parseProfessionPills(rest) : []
      return {
        label,
        segments: parseChronicleSegments(rest),
        professions,
        hasItems: /\[\[item:\d+\|/.test(rest),
      }
    }
    const inlineProfs = parseProfessionPills(line)
    return {
      label: '',
      segments: parseChronicleSegments(line),
      professions: inlineProfs,
      hasItems: /\[\[item:\d+\|/.test(line),
    }
  })
}
