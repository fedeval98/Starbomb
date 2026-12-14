import { ALL_REAGENT_IDS, REAGENTS } from '../src/lib/professions/recipes.js'
import { normalizeCharacterKey } from './tracker.js'

const TRACKED_AH_IDS = new Set(ALL_REAGENT_IDS.filter((id) => !REAGENTS[id]?.vendor))

// IDs de ruleset verificados en dynamic-forever-eu: 1=JcJ, 2=Normal, 3=RP (Juego de rol), 15=RP-JcJ
const FOREVER_RULESET_IDS = {
  pvp: 1,
  normal: 2,
  pve: 2,
  rp: 3,
  rppvp: 15,
}

// IDs de razas y clases de la Alianza en WoW Forever (verificados contra el roster oficial de STARBOMB)
const PLAYABLE_RACES_ES = {
  1: 'Humano',
  3: 'Enano',
  4: 'Elfo de la Noche',
  7: 'Gnomo',
  95: 'Skyborne (Cielonato)',
}

const PLAYABLE_CLASSES_ES = {
  1: 'Guerrero',
  2: 'Paladín',
  3: 'Cazador',
  4: 'Pícaro',
  5: 'Sacerdote',
  7: 'Chamán',
  8: 'Mago',
  9: 'Brujo',
  11: 'Druida',
}

// IDs oficiales de profesiones WoW Classic / Forever -> nombre español + enlace a nuestra calculadora /profesiones
const BLIZZARD_PROFESSIONS_BY_ID = {
  171: { id: 'alchemy', name: 'Alquimia', guideId: 'alchemy' },
  164: { id: 'blacksmithing', name: 'Herrería', guideId: 'blacksmithing' },
  202: { id: 'engineering', name: 'Ingeniería', guideId: 'engineering' },
  333: { id: 'enchanting', name: 'Encantamiento', guideId: 'enchanting' },
  197: { id: 'tailoring', name: 'Sastrería', guideId: 'tailoring' },
  165: { id: 'leatherworking', name: 'Peletería', guideId: 'leatherworking' },
  182: { id: 'herbalism', name: 'Herboristería', guideId: 'herbalism' },
  186: { id: 'mining', name: 'Minería', guideId: 'mining' },
  393: { id: 'skinning', name: 'Desuello', guideId: 'skinning' },
  185: { id: 'cooking', name: 'Cocina', guideId: 'cooking' },
  129: { id: 'firstaid', name: 'Primeros Auxilios', guideId: 'firstaid' },
  356: { id: 'fishing', name: 'Pesca', guideId: '' },
}

const BLIZZARD_PROFESSIONS_BY_NAME = {
  alchemy: BLIZZARD_PROFESSIONS_BY_ID[171],
  alquimia: BLIZZARD_PROFESSIONS_BY_ID[171],
  blacksmithing: BLIZZARD_PROFESSIONS_BY_ID[164],
  herreria: BLIZZARD_PROFESSIONS_BY_ID[164],
  engineering: BLIZZARD_PROFESSIONS_BY_ID[202],
  ingenieria: BLIZZARD_PROFESSIONS_BY_ID[202],
  enchanting: BLIZZARD_PROFESSIONS_BY_ID[333],
  encantamiento: BLIZZARD_PROFESSIONS_BY_ID[333],
  tailoring: BLIZZARD_PROFESSIONS_BY_ID[197],
  sastreria: BLIZZARD_PROFESSIONS_BY_ID[197],
  leatherworking: BLIZZARD_PROFESSIONS_BY_ID[165],
  peleteria: BLIZZARD_PROFESSIONS_BY_ID[165],
  herbalism: BLIZZARD_PROFESSIONS_BY_ID[182],
  herboristeria: BLIZZARD_PROFESSIONS_BY_ID[182],
  mining: BLIZZARD_PROFESSIONS_BY_ID[186],
  mineria: BLIZZARD_PROFESSIONS_BY_ID[186],
  skinning: BLIZZARD_PROFESSIONS_BY_ID[393],
  desuello: BLIZZARD_PROFESSIONS_BY_ID[393],
  cooking: BLIZZARD_PROFESSIONS_BY_ID[185],
  cocina: BLIZZARD_PROFESSIONS_BY_ID[185],
  'first aid': BLIZZARD_PROFESSIONS_BY_ID[129],
  'primeros auxilios': BLIZZARD_PROFESSIONS_BY_ID[129],
  fishing: BLIZZARD_PROFESSIONS_BY_ID[356],
  pesca: BLIZZARD_PROFESSIONS_BY_ID[356],
}

export function isBlizzardConfigured(env) {
  return Boolean(
    env?.BLIZZARD_CLIENT_ID &&
      env?.BLIZZARD_CLIENT_SECRET &&
      String(env.BLIZZARD_CLIENT_ID).trim().length > 4 &&
      String(env.BLIZZARD_CLIENT_SECRET).trim().length > 4,
  )
}

async function getBlizzardAccessToken(env) {
  const credentials = btoa(`${env.BLIZZARD_CLIENT_ID.trim()}:${env.BLIZZARD_CLIENT_SECRET.trim()}`)
  const res = await fetch('https://oauth.battle.net/token', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${credentials}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
    signal: AbortSignal.timeout(10000),
  })

  if (!res.ok) {
    const detail = await res.text().catch(() => '')
    throw new Error(`Blizzard OAuth respondió ${res.status}: ${detail.slice(0, 140)}`)
  }
  const data = await res.json()
  if (!data?.access_token) {
    throw new Error('Blizzard OAuth no devolvió access_token.')
  }
  return data.access_token
}

async function fetchBlizzardJson(url, token, ifModifiedSince = '') {
  const headers = {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'StarbombGuild/1.0',
  }
  if (ifModifiedSince) {
    headers['If-Modified-Since'] = ifModifiedSince
  }
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(15000),
  })
  if (res.status === 304) {
    return { ok: true, notModified: true, status: 304, data: null, lastModified: ifModifiedSince }
  }
  if (!res.ok) {
    return { ok: false, notModified: false, status: res.status, data: null, lastModified: '' }
  }
  const data = await res.json().catch(() => null)
  return {
    ok: true,
    notModified: false,
    status: res.status,
    data,
    lastModified: res.headers.get('Last-Modified') || '',
  }
}

/**
 * Escanea un stream JSON masivo de subastas (200k+ entradas) en memoria constante O(1),
 * extrayendo únicamente el precio mínimo unitario de nuestros ~80 materiales rastreados.
 */
async function scanAuctionStreamForTrackedItems(response, minPriceMap) {
  if (!response.body) return
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let carry = ''

  // Cada entrada en Forever tiene: {"id":...,"item":{"id":1234},...,"buyout":25900,"quantity":1,...}
  const entryRx = /"item"\s*:\s*\{\s*"id"\s*:\s*(\d+)[^}]*\}[^}]{0,220}?\}/g
  const buyoutRx = /"buyout"\s*:\s*(\d+)/
  const unitPriceRx = /"unit_price"\s*:\s*(\d+)/
  const qtyRx = /"quantity"\s*:\s*(\d+)/

  while (true) {
    const { done, value } = await reader.read()
    const chunk = carry + (value ? decoder.decode(value, { stream: !done }) : '')
    if (done) {
      let match
      entryRx.lastIndex = 0
      while ((match = entryRx.exec(chunk)) !== null) {
        const itemId = Number(match[1])
        if (!TRACKED_AH_IDS.has(itemId)) continue
        const slice = match[0]
        const uMatch = slice.match(unitPriceRx)
        const bMatch = slice.match(buyoutRx)
        const qMatch = slice.match(qtyRx)
        const qty = Math.max(1, qMatch ? Number(qMatch[1]) : 1)
        const unitCopper = uMatch
          ? Number(uMatch[1])
          : bMatch
            ? Math.round(Number(bMatch[1]) / qty)
            : 0
        if (unitCopper > 0) {
          const prev = minPriceMap.get(itemId)
          if (prev === undefined || unitCopper < prev) minPriceMap.set(itemId, unitCopper)
        }
      }
      break
    }

    // Procesar hasta el último cierre de objeto para no cortar una entrada entre chunks
    const safeCut = chunk.lastIndexOf('},{')
    if (safeCut <= 0) {
      carry = chunk.slice(-512)
      continue
    }
    const processPart = chunk.slice(0, safeCut + 1)
    carry = chunk.slice(safeCut + 1)

    let match
    entryRx.lastIndex = 0
    while ((match = entryRx.exec(processPart)) !== null) {
      const itemId = Number(match[1])
      if (!TRACKED_AH_IDS.has(itemId)) continue
      const slice = match[0]
      const uMatch = slice.match(unitPriceRx)
      const bMatch = slice.match(buyoutRx)
      const qMatch = slice.match(qtyRx)
      const qty = Math.max(1, qMatch ? Number(qMatch[1]) : 1)
      const unitCopper = uMatch
        ? Number(uMatch[1])
        : bMatch
          ? Math.round(Number(bMatch[1]) / qty)
          : 0
      if (unitCopper > 0) {
        const prev = minPriceMap.get(itemId)
        if (prev === undefined || unitCopper < prev) minPriceMap.set(itemId, unitCopper)
      }
    }
  }
}

/**
 * Sincroniza precios mínimos unitarios (en cobre) de los materiales rastreados
 * desde la API oficial de Blizzard para WoW Forever (EU-RP Alianza, ruleset 3 / house 110).
 */
export async function syncBlizzardAhPrices(env, { force = false } = {}) {
  if (!isBlizzardConfigured(env)) {
    return {
      synced: false,
      mode: 'baseline',
      updatedCount: 0,
      ruleset: `${(env?.BLIZZARD_REGION || 'eu').toUpperCase()}-${(env?.BLIZZARD_RULESET || 'rp').toUpperCase()}`,
      message:
        'Faltan configurar BLIZZARD_CLIENT_ID y BLIZZARD_CLIENT_SECRET. Mientras tanto se usan precios base y ediciones de la guild.',
    }
  }

  const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
  const desiredRuleset = String(env.BLIZZARD_RULESET || 'rp').trim().toLowerCase()
  const namespace = `dynamic-forever-${region}`
  const apiBase = `https://${region}.api.blizzard.com`
  const rulesetId = FOREVER_RULESET_IDS[desiredRuleset] || 3
  const rulesetLabel = `${region.toUpperCase()}-${desiredRuleset.toUpperCase()}`
  const houseId = 110 // Casa de subastas de la Alianza verificada en ruleset 3 (EU-RP)

  const token = await getBlizzardAccessToken(env)

  const lastModRow = await env.DB.prepare(
    "SELECT value FROM guild_meta WHERE key = 'ah_last_modified'",
  ).first()
  const prevLastModified = force ? '' : lastModRow?.value || ''

  const headers = {
    Authorization: `Bearer ${token}`,
    'User-Agent': 'StarbombGuild/1.0',
  }
  if (prevLastModified) headers['If-Modified-Since'] = prevLastModified

  const res = await fetch(
    `${apiBase}/data/wow/ruleset/${rulesetId}/auctions/${houseId}/commodities?namespace=${namespace}`,
    { headers, signal: AbortSignal.timeout(25000) },
  )

  const syncedAt = new Date().toISOString()

  if (res.status === 304) {
    await env.DB.prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('last_ah_sync', ?)")
      .bind(syncedAt)
      .run()
    return {
      synced: true,
      notModified: true,
      mode: 'live',
      updatedCount: 0,
      ruleset: rulesetLabel,
      houseId,
      syncedAt,
    }
  }

  if (!res.ok) {
    throw new Error(`Blizzard AH EU-RP respondió HTTP ${res.status}.`)
  }

  const nextLastModified = res.headers.get('Last-Modified') || ''
  const minPrices = new Map()
  await scanAuctionStreamForTrackedItems(res, minPrices)

  const statements = []
  for (const [itemId, priceCopper] of minPrices.entries()) {
    statements.push(
      env.DB.prepare(
        `INSERT INTO ah_prices (item_id, price_copper, source, updated_at)
         VALUES (?, ?, 'blizzard', ?)
         ON CONFLICT(item_id) DO UPDATE SET
           price_copper = excluded.price_copper,
           source = 'blizzard',
           updated_at = excluded.updated_at`,
      ).bind(itemId, priceCopper, syncedAt),
    )
  }

  statements.push(
    env.DB.prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('last_ah_sync', ?)").bind(
      syncedAt,
    ),
    env.DB.prepare(
      "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('ah_source_label', ?)",
    ).bind(`Blizzard API · WoW Forever ${rulesetLabel} (Alianza)`),
  )

  if (nextLastModified) {
    statements.push(
      env.DB.prepare(
        "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('ah_last_modified', ?)",
      ).bind(nextLastModified),
    )
  }

  if (statements.length > 0) {
    await env.DB.batch(statements)
  }

  return {
    synced: true,
    mode: 'live',
    updatedCount: minPrices.size,
    ruleset: rulesetLabel,
    houseId,
    syncedAt,
  }
}

function mapBlizzardProfession(entry, updatedAt) {
  const profId = Number(entry?.profession?.id || 0)
  const rawName = String(entry?.profession?.name || '')
  const meta =
    BLIZZARD_PROFESSIONS_BY_ID[profId] ||
    BLIZZARD_PROFESSIONS_BY_NAME[normalizeCharacterKey(rawName)] || {
      id: normalizeCharacterKey(rawName).replace(/[^a-z0-9]+/g, '-'),
      name: rawName || 'Profesión',
      guideId: '',
    }

  const tiers = Array.isArray(entry?.tiers) ? entry.tiers : []
  let bestSkill = 0
  let bestMax = 0
  const recipeMap = new Map()
  for (const t of tiers) {
    const sp = Number(t?.skill_points || 0)
    const mp = Number(t?.max_skill_points || 0)
    if (sp >= bestSkill) {
      bestSkill = sp
      bestMax = Math.max(mp, sp)
    }
    if (Array.isArray(t?.known_recipes)) {
      for (const r of t.known_recipes) {
        const rid = Number(r?.id || 0)
        const rname = String(r?.name || '').trim()
        if (rid > 0 && rname && !recipeMap.has(rid)) {
          recipeMap.set(rid, { id: rid, name: rname })
        }
      }
    }
  }
  if (bestSkill <= 0 && entry?.skill_points) {
    bestSkill = Number(entry.skill_points || 0)
    bestMax = Number(entry.max_skill_points || bestSkill)
  }
  if (bestSkill <= 0) return null

  const recipes = [...recipeMap.values()]

  return {
    id: meta.id,
    name: meta.name,
    guideId: meta.guideId,
    skill: bestSkill,
    maxSkill: bestMax || (bestSkill <= 75 ? 75 : bestSkill <= 150 ? 150 : bestSkill <= 225 ? 225 : 300),
    lastGain: 0,
    recipeCount: recipes.length,
    recipes,
    updatedAt,
  }
}

const QUALITY_LABELS_ES = {
  UNCOMMON: 'Poco común',
  RARE: 'Raro',
  EPIC: 'Épico',
  LEGENDARY: 'Legendario',
}

const QUALITY_RANK = {
  POOR: 0,
  COMMON: 1,
  UNCOMMON: 2,
  RARE: 3,
  EPIC: 4,
  LEGENDARY: 5,
}

const IGNORED_GEAR_SLOTS = new Set(['SHIRT', 'TABARD'])

function guildRankTitle(rank) {
  if (rank === 0) return 'Maestro de Hermandad'
  if (rank === 1) return 'Oficial'
  if (rank === 2) return 'Veterano'
  return ''
}

function parseEquipmentSnapshot(data) {
  const items = Array.isArray(data?.equipped_items) ? data.equipped_items : []
  const snap = {}
  for (const it of items) {
    const slot = String(it?.slot?.type || '')
    if (!slot || IGNORED_GEAR_SLOTS.has(slot)) continue
    const id = Number(it?.item?.id || 0)
    const name = String(it?.name || '').trim()
    if (!id || !name) continue
    snap[slot] = {
      id,
      name,
      slotName: String(it?.slot?.name || slot),
      quality: String(it?.quality?.type || 'COMMON').toUpperCase(),
      subclass: String(it?.item_subclass?.name || ''),
      armor: String(it?.armor?.display?.display_string || ''),
      stats: Array.isArray(it?.stats)
        ? it.stats
            .map((s) => String(s?.display?.display_string || '').trim())
            .filter(Boolean)
            .slice(0, 4)
        : [],
      enchants: Array.isArray(it?.enchantments)
        ? it.enchantments
            .map((e) => String(e?.display_string || '').trim())
            .filter(Boolean)
            .slice(0, 2)
        : [],
      reqLevel: Number(it?.requirements?.level?.value || 0),
      weaponDamage: String(it?.weapon?.damage?.display_string || ''),
      weaponSpeed: String(it?.weapon?.attack_speed?.display_string || ''),
      weaponDps: String(it?.weapon?.dps?.display_string || ''),
    }
  }
  return snap
}

function parseCharacterStats(data) {
  if (!data || typeof data !== 'object' || data.code) return null
  const num = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? Math.round(n) : 0
  }
  const pct = (v) => {
    const n = Number(v)
    return Number.isFinite(n) ? Number(n.toFixed(1)) : 0
  }
  const health = num(data.health)
  if (health <= 0) return null
  return {
    health,
    power: num(data.power),
    powerType: String(data.power_type?.name || 'Maná'),
    strength: num(data.strength?.effective ?? data.strength?.base),
    agility: num(data.agility?.effective ?? data.agility?.base),
    intellect: num(data.intellect?.effective ?? data.intellect?.base),
    stamina: num(data.stamina?.effective ?? data.stamina?.base),
    spirit: num(data.spirit?.effective ?? data.spirit?.base),
    armor: num(data.armor?.effective ?? data.armor?.base),
    meleeCrit: pct(data.melee_crit?.value),
    spellCrit: pct(data.spell_crit?.value),
    rangedCrit: pct(data.ranged_crit?.value),
    dodge: pct(data.dodge?.value),
    parry: pct(data.parry?.value),
    block: pct(data.block?.value),
    spellPower: num(data.spell_power),
    attackPower: num(data.attack_power),
  }
}

const PURE_DPS_CLASSES = new Set([
  'mago',
  'mage',
  'brujo',
  'warlock',
  'picaro',
  'rogue',
  'cazador',
  'hunter',
])

const BEAR_TANK_HINTS = [
  'piel gruesa',
  'thick hide',
  'instinto feral',
  'feral instinct',
  'supervivencia',
  'survival of the fittest',
  'carga feral',
  'feral charge',
  'forma de oso',
  'bear form',
]

export function inferCharacterRole(className = '', trees = []) {
  const cls = normalizeName(className)
  if (PURE_DPS_CLASSES.has(cls)) return 'dps'

  const sortedTrees = [...(trees || [])].sort(
    (a, b) => Number(b.spentPoints || 0) - Number(a.spentPoints || 0),
  )
  const top = sortedTrees[0]
  const topName = normalizeName(top?.name || '')
  const hasSpent = Number(top?.spentPoints || 0) > 0

  if (!hasSpent) {
    if (cls.includes('sacerdote') || cls.includes('priest')) return 'healer'
    return 'dps'
  }

  if (cls.includes('guerrero') || cls.includes('warrior')) {
    return topName.includes('proteccion') || topName.includes('protection') ? 'tank' : 'dps'
  }

  if (cls.includes('paladin')) {
    if (topName.includes('sagrado') || topName.includes('holy')) return 'healer'
    if (topName.includes('proteccion') || topName.includes('protection')) return 'tank'
    return 'dps'
  }

  if (cls.includes('sacerdote') || cls.includes('priest')) {
    if (topName.includes('sombra') || topName.includes('shadow')) return 'dps'
    return 'healer'
  }

  if (cls.includes('chaman') || cls.includes('shaman')) {
    if (
      topName.includes('restauracion') ||
      topName.includes('recuperacion') ||
      topName.includes('restoration')
    ) {
      return 'healer'
    }
    return 'dps'
  }

  if (cls.includes('druida') || cls.includes('druid')) {
    if (
      topName.includes('restauracion') ||
      topName.includes('recuperacion') ||
      topName.includes('restoration')
    ) {
      return 'healer'
    }
    if (topName.includes('feral')) {
      const tankPts = (top?.talents || []).reduce((acc, t) => {
        const n = normalizeName(t.name)
        const d = normalizeName(t.description)
        const isTank = BEAR_TANK_HINTS.some((h) => n.includes(h) || d.includes(h))
        return acc + (isTank ? Number(t.rank || 1) : 0)
      }, 0)
      return tankPts >= 5 ? 'tank' : 'dps'
    }
    return 'dps'
  }

  return 'dps'
}

export function parseSpecializationsSnapshot(specData, className = '') {
  const rawGroups = Array.isArray(specData?.specialization_groups)
    ? specData.specialization_groups
    : []

  const groups = rawGroups.map((group) => {
    const trees = (Array.isArray(group.specializations) ? group.specializations : [])
      .map((sp) => {
        const talents = (Array.isArray(sp.talents) ? sp.talents : [])
          .map((t) => ({
            id: Number(t?.talent?.id || 0),
            spellId: Number(t?.spell_tooltip?.spell?.id || 0),
            name: String(t?.talent?.name || t?.spell_tooltip?.spell?.name || '').trim(),
            rank: Number(t?.talent_rank || 1),
            description: String(t?.spell_tooltip?.description || '').trim(),
            castTime: String(t?.spell_tooltip?.cast_time || '').trim(),
            powerCost: String(t?.spell_tooltip?.power_cost || '').trim(),
            cooldown: String(t?.spell_tooltip?.cooldown || '').trim(),
          }))
          .filter((t) => t.name)

        const spentPoints = Number.isFinite(Number(sp.spent_points))
          ? Number(sp.spent_points)
          : talents.reduce((sum, t) => sum + t.rank, 0)

        return {
          id: Number(sp?.specialization?.id || 0),
          name: String(sp?.specialization_name || sp?.specialization?.name || '').trim(),
          spentPoints,
          talents,
        }
      })
      .filter((tr) => tr.name)

    const totalPoints = trees.reduce((sum, tr) => sum + tr.spentPoints, 0)
    const primaryTree = [...trees].sort((a, b) => b.spentPoints - a.spentPoints)[0] || null
    const role = inferCharacterRole(className, trees)

    return {
      isActive: Boolean(group.is_active),
      totalPoints,
      primarySpec: primaryTree && primaryTree.spentPoints > 0 ? primaryTree.name : '',
      role,
      trees,
    }
  })

  const activeGroup = groups.find((g) => g.isActive) || groups[0] || null
  const role = activeGroup ? activeGroup.role : inferCharacterRole(className, [])
  const primarySpec = activeGroup?.primarySpec || ''
  const totalPoints = activeGroup?.totalPoints || 0
  const pointsSplit = activeGroup?.trees?.length
    ? activeGroup.trees.map((t) => t.spentPoints).join('/')
    : ''

  return {
    role,
    primarySpec,
    totalPoints,
    pointsSplit,
    groups,
  }
}

const WEB_ARMORY_POWER_TYPES_ES = {
  MANA: 'Maná',
  ENERGY: 'Energía',
  RAGE: 'Ira',
  FOCUS: 'Enfoque',
}

export function extractWebArmoryInitialState(html) {
  if (typeof html !== 'string' || !html) return null
  const marker = 'characterProfileInitialState'
  const markerIdx = html.indexOf(marker)
  if (markerIdx < 0) return null
  const braceStart = html.indexOf('{', markerIdx)
  if (braceStart < 0) return null

  let depth = 0
  let inString = false
  let escaped = false
  let braceEnd = -1
  for (let i = braceStart; i < html.length; i += 1) {
    const ch = html[i]
    if (inString) {
      if (escaped) {
        escaped = false
      } else if (ch === '\\') {
        escaped = true
      } else if (ch === '"') {
        inString = false
      }
      continue
    }
    if (ch === '"') {
      inString = true
    } else if (ch === '{') {
      depth += 1
    } else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        braceEnd = i
        break
      }
    }
  }
  if (braceEnd < 0) return null
  try {
    return JSON.parse(html.slice(braceStart, braceEnd + 1))
  } catch {
    return null
  }
}

export function parseWebArmoryStats(rawStats) {
  if (!rawStats || typeof rawStats !== 'object') return null
  const statMap = new Map()
  const collect = (list) => {
    if (!Array.isArray(list)) return
    for (const entry of list) {
      const key = String(entry?.enum || '').toUpperCase()
      if (!key) continue
      const val = entry?.value?.value ?? entry?.details?.effective?.value
      if (Number.isFinite(Number(val)) && !statMap.has(key)) {
        statMap.set(key, Number(val))
      }
    }
  }
  collect(rawStats.basic?.primary)
  collect(rawStats.basic?.secondary)
  collect(rawStats.overview)
  if (Array.isArray(rawStats.groups)) {
    for (const g of rawStats.groups) collect(g?.stats)
  }

  const num = (key) => {
    const n = statMap.get(key)
    return Number.isFinite(n) ? Math.round(n) : 0
  }
  const pct = (key) => {
    const n = statMap.get(key)
    return Number.isFinite(n) ? Number(n.toFixed(1)) : 0
  }

  const health = num('HEALTH')
  if (health <= 0) return null

  let powerType = 'Maná'
  let power = 0
  for (const [k, label] of Object.entries(WEB_ARMORY_POWER_TYPES_ES)) {
    if (statMap.has(k)) {
      powerType = label
      power = num(k)
      break
    }
  }

  const crit = pct('CRITICALSTRIKE')
  return {
    health,
    power,
    powerType,
    strength: num('STRENGTH'),
    agility: num('AGILITY'),
    intellect: num('INTELLECT'),
    stamina: num('STAMINA'),
    spirit: num('SPIRIT'),
    armor: num('ARMOR'),
    meleeCrit: crit,
    spellCrit: crit,
    rangedCrit: crit,
    dodge: pct('DODGE'),
    parry: pct('PARRY'),
    block: pct('BLOCK'),
    spellPower: num('SPELLPOWER'),
    attackPower: num('ATTACKPOWER'),
  }
}

export function parseWebArmorySpecs(rawSpecs, className = '') {
  if (!Array.isArray(rawSpecs) || rawSpecs.length === 0) return null

  const trees = rawSpecs
    .map((sp) => {
      const talents = (Array.isArray(sp?.talents) ? sp.talents : [])
        .map((t) => ({
          id: Number(t?.id || 0),
          spellId: 0,
          name: String(t?.name || '').trim(),
          rank: Number(t?.rank || 1),
          description: String(t?.description || '').trim(),
          castTime: String(t?.cast || '').trim(),
          powerCost: String(t?.cost || '').trim(),
          cooldown: String(t?.cooldown || '').trim(),
        }))
        .filter((t) => t.name)

      const spentPoints = Number.isFinite(Number(sp?.spentPoints))
        ? Number(sp.spentPoints)
        : talents.reduce((sum, t) => sum + t.rank, 0)

      return {
        id: 0,
        name: String(sp?.name || '').trim(),
        spentPoints,
        talents,
      }
    })
    .filter((tr) => tr.name)

  if (!trees.length) return null

  const totalPoints = trees.reduce((sum, tr) => sum + tr.spentPoints, 0)
  const primaryTree = [...trees].sort((a, b) => b.spentPoints - a.spentPoints)[0] || null
  const primarySpec = primaryTree && primaryTree.spentPoints > 0 ? primaryTree.name : ''
  const role = inferCharacterRole(className, trees)
  const pointsSplit = trees.length > 1 ? trees.map((t) => t.spentPoints).join('/') : ''

  return {
    role,
    primarySpec,
    totalPoints,
    pointsSplit,
    groups: [
      {
        isActive: true,
        totalPoints,
        primarySpec,
        role,
        trees,
      },
    ],
  }
}

export function parseWebArmoryProfessions(rawProfs, syncedAt) {
  if (!rawProfs || typeof rawProfs !== 'object') return null
  const allEntries = [
    ...(Array.isArray(rawProfs.primaries) ? rawProfs.primaries : []),
    ...(Array.isArray(rawProfs.secondaries) ? rawProfs.secondaries : []),
  ]
  const profMap = {}
  for (const entry of allEntries) {
    const adapted = {
      profession: { id: entry?.id, name: entry?.name },
      tiers: (Array.isArray(entry?.tiers) ? entry.tiers : []).map((t) => ({
        skill_points: t?.skillPoints ?? t?.skill_points ?? 0,
        max_skill_points: t?.maxSkillPoints ?? t?.max_skill_points ?? 0,
      })),
    }
    const mapped = mapBlizzardProfession(adapted, syncedAt)
    if (mapped) profMap[mapped.id] = mapped
  }
  return Object.keys(profMap).length > 0 ? profMap : null
}

/**
 * Fallback oficial a la Armería Web de Blizzard (`worldofwarcraft.blizzard.com`)
 * para personajes de WoW Forever cuyo endpoint público OAuth devuelve 404.
 * Obtiene equipo, stats, talentos, profesiones y media en 1 solo request HTTP.
 */
async function fetchBlizzardWebArmoryDetail(
  region,
  blizzardSlug,
  className = '',
  syncedAt = new Date().toISOString(),
) {
  const slug = encodeURIComponent(String(blizzardSlug || '').trim().toLowerCase())
  if (!slug) return null
  const url = `https://worldofwarcraft.blizzard.com/es-es/forever/${region}/armory/character/${slug}`
  try {
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (compatible; StarbombGuild/1.0)',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(10000),
    })
    if (!res.ok) return null
    const html = await res.text()
    const initialState = extractWebArmoryInitialState(html)
    const ch = initialState?.character
    if (!ch || typeof ch !== 'object') return null

    const gearItems = ch.gear && typeof ch.gear === 'object' ? Object.values(ch.gear) : []
    const equipment = parseEquipmentSnapshot({ equipped_items: gearItems })
    const stats = parseWebArmoryStats(ch.stats)
    const talents = parseWebArmorySpecs(ch.specs, className || ch.class?.name || '')
    const professions = parseWebArmoryProfessions(ch.professions, syncedAt)
    const avatarUrl = String(ch.avatar?.url || '')
    const mainRenderUrl = String(ch.render?.foreground?.url || ch.render?.foregroundSd?.url || '')

    const hasEquip = Object.keys(equipment).length > 0
    if (!hasEquip && !stats && !talents && !professions && !avatarUrl) return null

    return {
      equipment: hasEquip ? equipment : null,
      stats,
      talents,
      professions,
      avatarUrl,
      mainRenderUrl,
    }
  } catch (err) {
    console.error(
      JSON.stringify({ event: 'blizzard_web_armory_error', slug: blizzardSlug, error: String(err) }),
    )
    return null
  }
}

/**
 * Obtiene equipo completo, estadísticas en vivo, talentos y render 3D cuerpo completo
 * de un personaje puntual desde Blizzard API (`profile-forever-{region}`).
 * Si la API OAuth devuelve 404 para el personaje, usa automáticamente la Armería Web
 * oficial de Blizzard como respaldo en 1 subrequest.
 */
export async function fetchBlizzardCharacterLiveDetail(env, blizzardSlug, className = '') {
  if (!isBlizzardConfigured(env) || !blizzardSlug) return null

  const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
  const namespace = `profile-forever-${region}`
  const apiBase = `https://${region}.api.blizzard.com`
  const slug = encodeURIComponent(String(blizzardSlug).trim().toLowerCase())

  try {
    const token = await getBlizzardAccessToken(env)
    const [equipRes, statsRes, mediaRes, specRes] = await Promise.all([
      fetchBlizzardJson(
        `${apiBase}/profile/wow/character/${slug}/equipment?namespace=${namespace}&locale=es_ES`,
        token,
      ),
      fetchBlizzardJson(
        `${apiBase}/profile/wow/character/${slug}/statistics?namespace=${namespace}&locale=es_ES`,
        token,
      ),
      fetchBlizzardJson(
        `${apiBase}/profile/wow/character/${slug}/character-media?namespace=${namespace}`,
        token,
      ),
      fetchBlizzardJson(
        `${apiBase}/profile/wow/character/${slug}/specializations?namespace=${namespace}&locale=es_ES`,
        token,
      ),
    ])

    const api404All = [equipRes, statsRes, mediaRes, specRes].every(
      (res) => !res.ok && res.status === 404,
    )

    if (api404All) {
      const webDetail = await fetchBlizzardWebArmoryDetail(region, blizzardSlug, className)
      if (webDetail) {
        return {
          ...webDetail,
          profileHidden: false,
        }
      }
      return {
        equipment: null,
        stats: null,
        talents: null,
        professions: null,
        avatarUrl: '',
        mainRenderUrl: '',
        profileHidden: true,
      }
    }

    const equipment = equipRes.ok && equipRes.data ? parseEquipmentSnapshot(equipRes.data) : null
    const stats = statsRes.ok && statsRes.data ? parseCharacterStats(statsRes.data) : null
    const talents =
      specRes.ok && specRes.data ? parseSpecializationsSnapshot(specRes.data, className) : null

    let avatarUrl = ''
    let mainRenderUrl = ''
    if (mediaRes.ok && Array.isArray(mediaRes.data?.assets)) {
      const assets = mediaRes.data.assets
      avatarUrl =
        assets.find((a) => a.key === 'avatar')?.value ||
        assets.find((a) => a.key === 'avatar-sd')?.value ||
        ''
      mainRenderUrl =
        assets.find((a) => a.key === 'main-raw')?.value ||
        assets.find((a) => a.key === 'main-sd-raw')?.value ||
        assets.find((a) => a.key === 'main')?.value ||
        ''
    }

    return {
      equipment: equipment && Object.keys(equipment).length > 0 ? equipment : null,
      stats,
      talents,
      professions: null,
      avatarUrl,
      mainRenderUrl,
      profileHidden: false,
      profileHidden: false,
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'blizzard_char_detail_error', slug: blizzardSlug, error: String(err) }))
    return null
  }
}

/**
 * Carga y cachea permanentemente en D1 (`item_icons`) los íconos oficiales de ítems
 * desde Blizzard API (`/data/wow/media/item/{id}?namespace=static-forever-{region}`).
 * Nunca vuelve a pedir un item_id que ya esté en D1 y respeta `maxFetch` por llamada.
 */
export async function resolveMissingItemIcons(env, itemIds, maxFetch = 18) {
  const uniqueIds = [...new Set((itemIds || []).map(Number).filter((n) => Number.isFinite(n) && n > 0))]
  const iconMap = new Map()
  if (uniqueIds.length === 0) return iconMap

  try {
    const { results } = await env.DB.prepare('SELECT item_id, icon_url FROM item_icons').all()
    for (const row of results || []) {
      if (row.icon_url) iconMap.set(Number(row.item_id), row.icon_url)
    }
  } catch {
    return iconMap
  }

  const missing = uniqueIds.filter((id) => !iconMap.has(id)).slice(0, Math.max(0, maxFetch))
  if (missing.length === 0 || !isBlizzardConfigured(env)) return iconMap

  const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
  const namespace = `static-forever-${region}`
  const apiBase = `https://${region}.api.blizzard.com`

  try {
    const token = await getBlizzardAccessToken(env)
    const fetched = []
    for (let i = 0; i < missing.length; i += 6) {
      const batch = missing.slice(i, i + 6)
      await Promise.all(
        batch.map(async (id) => {
          const res = await fetchBlizzardJson(
            `${apiBase}/data/wow/media/item/${id}?namespace=${namespace}`,
            token,
          )
          const iconAsset = Array.isArray(res.data?.assets)
            ? res.data.assets.find((a) => a.key === 'icon') || res.data.assets[0]
            : null
          if (iconAsset?.value) {
            iconMap.set(id, iconAsset.value)
            fetched.push([id, iconAsset.value])
          }
        }),
      )
    }

    if (fetched.length > 0) {
      const nowIso = new Date().toISOString()
      await env.DB.batch(
        fetched.map(([id, iconUrl]) =>
          env.DB.prepare(
            `INSERT INTO item_icons (item_id, icon_url, updated_at)
             VALUES (?, ?, ?)
             ON CONFLICT(item_id) DO UPDATE SET
               icon_url = excluded.icon_url,
               updated_at = excluded.updated_at`,
          ).bind(id, iconUrl, nowIso),
        ),
      )
    }
  } catch (err) {
    console.error(JSON.stringify({ event: 'blizzard_item_icons_error', error: String(err) }))
  }

  return iconMap
}

function fnv1aHex(str) {
  let hash = 0x811c9dc5
  const s = String(str || '')
  for (let i = 0; i < s.length; i += 1) {
    hash ^= s.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return (hash >>> 0).toString(16).padStart(8, '0')
}

/**
 * Compara el estado anterior vs actual de un personaje de la hermandad y genera
 * entradas limpias para el historial de Crónicas (nivel, profesiones, equipo, rango, ingreso).
 * Usa IDs determinísticos (sin timestamp aleatorio) para que `INSERT OR IGNORE` impida duplicados.
 */
export function buildCharacterChronicleEntries(member, prev, nextProfs, nextEquip, syncedAt, hadPriorGuildSync) {
  const entries = []
  const avatar = member.nextAvatar || ''
  const safeKey = member.nameKey.replace(/[^a-z0-9]+/g, '-')
  const makeEntry = (suffix, category, content, deterministic = false) => ({
    id: deterministic
      ? `blz-${safeKey}-${suffix}`
      : `blz-${safeKey}-${suffix}-${fnv1aHex(content)}`,
    author_name: 'Blizzard · WoW Forever',
    author_avatar: avatar,
    character_tag: member.displayName,
    category,
    content,
    channel_name: 'WoW Forever · EU-RP',
    posted_at: syncedAt,
  })

  if (!prev) {
    if (hadPriorGuildSync) {
      const meta = [member.race, member.className, member.level > 0 ? `Nv. ${member.level}` : '']
        .filter(Boolean)
        .join(' · ')
      entries.push(
        makeEntry('join', 'taberna', `¡Se unió a la hermandad Starbomb! (${meta})`, true),
      )
    }
    return entries
  }

  // 1) Subida de nivel
  const prevLevel = Number(prev.level || 0)
  if (prevLevel > 0 && member.level > prevLevel) {
    const diff = member.level - prevLevel
    const meta = [member.race, member.className].filter(Boolean).join(' · ')
    const levelText =
      diff === 1
        ? `¡Subió al nivel ${member.level}!`
        : `¡Subió del nivel ${prevLevel} al ${member.level}!`
    entries.push(
      makeEntry(
        `lvl-${member.level}`,
        'progreso',
        `${levelText}${meta ? ` · ${meta}` : ''}`,
        true,
      ),
    )
  }

  // 2) Progreso de profesiones
  let prevProfs
  try {
    prevProfs = JSON.parse(prev.professions_json || '{}') || {}
  } catch {
    prevProfs = {}
  }
  const hadPrevProfs = Object.keys(prevProfs).length > 0
  if (hadPrevProfs && nextProfs && Object.keys(nextProfs).length > 0) {
    const profChanges = []
    for (const [pid, curr] of Object.entries(nextProfs)) {
      const old = prevProfs[pid]
      if (old && curr.skill > old.skill) {
        profChanges.push(
          `${curr.name} ${old.skill} → ${curr.skill} (+${curr.skill - old.skill}) [${curr.skill}/${curr.maxSkill}]`,
        )
      } else if (!old && curr.skill > 0) {
        profChanges.push(`Aprendió ${curr.name} (${curr.skill}/${curr.maxSkill})`)
      }
    }
    if (profChanges.length > 0) {
      entries.push(
        makeEntry('prof', 'progreso', `Avance de profesiones:\n${profChanges.join('\n')}`),
      )
    }
  }

  // 3) Mejora de equipo (solo cuando ya existía snapshot previo para evitar spam inicial)
  let prevEquip
  try {
    prevEquip = JSON.parse(prev.equipment_json || '{}') || {}
  } catch {
    prevEquip = {}
  }
  const hadPrevEquip = Object.keys(prevEquip).length > 0
  if (hadPrevEquip && nextEquip && Object.keys(nextEquip).length > 0) {
    const upgrades = []
    for (const [slot, currItem] of Object.entries(nextEquip)) {
      const oldItem = prevEquip[slot]
      if (oldItem && oldItem.id === currItem.id) continue
      const qRank = QUALITY_RANK[currItem.quality] ?? 1
      if (qRank < 2) continue // Ignorar equipamiento gris/blanco
      const qLabel = QUALITY_LABELS_ES[currItem.quality] || currItem.quality
      const currToken = `[[item:${currItem.id}|${currItem.quality}|${currItem.name}]]`
      const prevToken = oldItem
        ? ` (antes: [[item:${oldItem.id}|${oldItem.quality || 'COMMON'}|${oldItem.name}]])`
        : ''
      upgrades.push(`${currToken} (${qLabel} · ${currItem.slotName})${prevToken}`)
    }
    if (upgrades.length > 0) {
      entries.push(
        makeEntry(
          'gear',
          'equipo',
          upgrades.length === 1
            ? `Mejoró su equipo: ${upgrades[0]}`
            : `Mejoró su equipo:\n${upgrades.slice(0, 4).join('\n')}`,
        ),
      )
    }
  }

  // 4) Ascenso de rango en la hermandad
  const prevRank = Number(prev.guild_rank ?? 99)
  if (prevRank < 99 && member.guildRank < prevRank) {
    const rankName = guildRankTitle(member.guildRank)
    if (rankName) {
      entries.push(
        makeEntry(
          `rank-${member.guildRank}`,
          'taberna',
          `¡Ascendió al rango de ${rankName} en la hermandad Starbomb!`,
          true,
        ),
      )
    }
  }

  return entries
}

/**
 * Sincroniza el roster oficial de la hermandad desde Blizzard API (`profile-forever-eu`):
 * - Lista completa de personajes con nivel, raza, clase y rango de hermandad
 * - Profesiones actualizadas (`/professions`), retratos 3D (`/character-media`) y equipamiento (`/equipment`)
 * - Registra automáticamente en `discord_logs` (Crónicas) cada subida de nivel, profesión, mejora de equipo o ingreso
 * Respeta el límite de subrequests de Cloudflare Workers (< 44 subrequests por ejecución).
 */
export async function syncBlizzardGuildRoster(env) {
  if (!isBlizzardConfigured(env)) {
    return {
      synced: false,
      membersCount: 0,
      professionsFetched: 0,
      avatarsFetched: 0,
      equipmentFetched: 0,
      chroniclesCreated: 0,
      message: 'Faltan configurar BLIZZARD_CLIENT_ID y BLIZZARD_CLIENT_SECRET.',
    }
  }

  // Lock liviano en D1 (TTL 45s) para evitar carreras entre cron */5 y visitas simultáneas
  try {
    const lockRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'blz_sync_lock'",
    ).first()
    if (lockRow?.value) {
      const lockAgeMs = Date.now() - new Date(lockRow.value).getTime()
      if (Number.isFinite(lockAgeMs) && lockAgeMs >= 0 && lockAgeMs < 45_000) {
        return {
          synced: false,
          skipped: true,
          membersCount: 0,
          professionsFetched: 0,
          avatarsFetched: 0,
          equipmentFetched: 0,
          chroniclesCreated: 0,
          message: 'Sincronización ya en curso.',
        }
      }
    }
    await env.DB.prepare(
      "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('blz_sync_lock', ?)",
    )
      .bind(new Date().toISOString())
      .run()
  } catch {
    // Continuar si guild_meta todavía no responde
  }

  try {
    return await runSyncBlizzardGuildRosterLocked(env)
  } finally {
    await env.DB.prepare("DELETE FROM guild_meta WHERE key = 'blz_sync_lock'")
      .run()
      .catch(() => {})
  }
}

async function runSyncBlizzardGuildRosterLocked(env) {

  const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
  const guildSlug = String(env.BLIZZARD_GUILD_SLUG || 'starbomb').trim().toLowerCase()
  const namespace = `profile-forever-${region}`
  const apiBase = `https://${region}.api.blizzard.com`

  const token = await getBlizzardAccessToken(env)

  const rosterRes = await fetchBlizzardJson(
    `${apiBase}/data/wow/guild/${encodeURIComponent(guildSlug)}/roster?namespace=${namespace}`,
    token,
  )
  if (!rosterRes.ok || !Array.isArray(rosterRes.data?.members)) {
    throw new Error(
      `No se pudo leer el roster de la hermandad "${guildSlug}" en Blizzard (HTTP ${rosterRes.status}).`,
    )
  }

  const lastGuildSyncRow = await env.DB.prepare(
    "SELECT value FROM guild_meta WHERE key = 'last_guild_sync'",
  ).first()
  const hadPriorGuildSync = Boolean(lastGuildSyncRow?.value)

  // Leer estado actual en D1 para conservar owner_user_id, recent_events, avatares y detectar cambios
  const existingMap = new Map()
  try {
    const { results } = await env.DB.prepare('SELECT * FROM tracked_characters').all()
    for (const row of results || []) {
      existingMap.set(row.name_key, row)
    }
  } catch {
    // Tabla recién creada o migración pendiente
  }

  const syncedAt = new Date().toISOString()
  const rosterMembers = rosterRes.data.members
    .map((m) => {
      const ch = m?.character
      if (!ch?.name) return null
      const fullName = ch.surname ? `${ch.name} ${ch.surname}`.trim() : ch.name.trim()
      const slug =
        ch.slug ||
        fullName
          .toLowerCase()
          .replace(/\s+/g, '-')
      const nameKey = normalizeCharacterKey(fullName)
      return {
        nameKey,
        displayName: fullName,
        slug,
        level: Number(ch.level || 0),
        race: PLAYABLE_RACES_ES[Number(ch.playable_race?.id)] || '',
        className: PLAYABLE_CLASSES_ES[Number(ch.playable_class?.id)] || '',
        guildRank: Number.isFinite(Number(m.rank)) ? Number(m.rank) : 99,
        existing: existingMap.get(nameKey) || null,
      }
    })
    .filter(Boolean)

  // Priorizar los personajes menos recientemente actualizados (si la guild supera ~21 PJs, rota progresivamente)
  const prioritized = [...rosterMembers].sort((a, b) => {
    const tA = a.existing?.updated_at ? new Date(a.existing.updated_at).getTime() : 0
    const tB = b.existing?.updated_at ? new Date(b.existing.updated_at).getTime() : 0
    return tA - tB
  })

  // Presupuesto de subrequests: 2 usados (OAuth + roster). Tope seguro: 42 subrequests adicionales
  // (reservamos hasta 4 para fallback de Armería Web si algún personaje da 404 en la API OAuth).
  let subrequestBudget = 38
  const profResults = new Map()
  const avatarResults = new Map()
  const equipResults = new Map()
  const statsResults = new Map()
  const talentsResults = new Map()
  const api404Members = new Map()

  // 1) Profesiones (rotando desde los menos actualizados)
  const profTargets = prioritized.filter((m) => m.level >= 5).slice(0, Math.min(10, subrequestBudget))
  subrequestBudget -= profTargets.length

  // 2) Avatares 3D solo para los que todavía no tienen avatar guardado
  const avatarTargets = prioritized
    .filter((m) => !m.existing?.avatar_url && m.level >= 5)
    .slice(0, Math.min(5, subrequestBudget))
  subrequestBudget -= avatarTargets.length

  // 3) Talentos y rol (prioriza quienes aún no tienen talentos/rol, luego rota por antigüedad)
  const talentsCandidates = [...rosterMembers]
    .filter((m) => m.level >= 10)
    .sort((a, b) => {
      const hasA = a.existing?.talents_json && a.existing.talents_json !== '{}' ? 1 : 0
      const hasB = b.existing?.talents_json && b.existing.talents_json !== '{}' ? 1 : 0
      if (hasA !== hasB) return hasA - hasB
      const tA = a.existing?.updated_at ? new Date(a.existing.updated_at).getTime() : 0
      const tB = b.existing?.updated_at ? new Date(b.existing.updated_at).getTime() : 0
      return tA - tB
    })
  const talentsTargets = talentsCandidates.slice(0, Math.max(0, Math.min(10, subrequestBudget)))
  subrequestBudget -= talentsTargets.length

  // 4) Equipamiento (prioriza quienes aún no tienen snapshot de equipo, luego rota por antigüedad)
  const equipCandidates = [...rosterMembers]
    .filter((m) => m.level >= 1)
    .sort((a, b) => {
      const hasA = a.existing?.equipment_json && a.existing.equipment_json !== '{}' ? 1 : 0
      const hasB = b.existing?.equipment_json && b.existing.equipment_json !== '{}' ? 1 : 0
      if (hasA !== hasB) return hasA - hasB
      const tA = a.existing?.updated_at ? new Date(a.existing.updated_at).getTime() : 0
      const tB = b.existing?.updated_at ? new Date(b.existing.updated_at).getTime() : 0
      return tA - tB
    })
  const equipTargets = equipCandidates.slice(0, Math.max(0, Math.min(9, subrequestBudget)))
  subrequestBudget -= equipTargets.length

  // 5) Estadísticas de combate (prioriza quienes aún no tienen stats_json, luego rota por antigüedad)
  const statsCandidates = [...rosterMembers]
    .filter((m) => m.level >= 1)
    .sort((a, b) => {
      const hasA = a.existing?.stats_json && a.existing.stats_json !== '{}' ? 1 : 0
      const hasB = b.existing?.stats_json && b.existing.stats_json !== '{}' ? 1 : 0
      if (hasA !== hasB) return hasA - hasB
      const tA = a.existing?.updated_at ? new Date(a.existing.updated_at).getTime() : 0
      const tB = b.existing?.updated_at ? new Date(b.existing.updated_at).getTime() : 0
      return tA - tB
    })
  const statsTargets = statsCandidates.slice(0, Math.max(0, Math.min(8, subrequestBudget)))

  const runBatched = async (items, fn) => {
    for (let i = 0; i < items.length; i += 6) {
      await Promise.all(items.slice(i, i + 6).map(fn))
    }
  }

  await runBatched(profTargets, async (m) => {
    const res = await fetchBlizzardJson(
      `${apiBase}/profile/wow/character/${encodeURIComponent(m.slug)}/professions?namespace=${namespace}`,
      token,
    )
    if (!res.ok || !res.data) {
      if (res.status === 404) api404Members.set(m.nameKey, m)
      return
    }
    const allEntries = [
      ...(Array.isArray(res.data.primaries) ? res.data.primaries : []),
      ...(Array.isArray(res.data.secondaries) ? res.data.secondaries : []),
    ]
    const profMap = {}
    for (const entry of allEntries) {
      const mapped = mapBlizzardProfession(entry, syncedAt)
      if (mapped) profMap[mapped.id] = mapped
    }
    profResults.set(m.nameKey, profMap)
  })

  await runBatched(avatarTargets, async (m) => {
    const res = await fetchBlizzardJson(
      `${apiBase}/profile/wow/character/${encodeURIComponent(m.slug)}/character-media?namespace=${namespace}`,
      token,
    )
    if (!res.ok || !Array.isArray(res.data?.assets)) {
      if (res.status === 404) api404Members.set(m.nameKey, m)
      return
    }
    const avatarAsset =
      res.data.assets.find((a) => a.key === 'avatar') ||
      res.data.assets.find((a) => a.key === 'avatar-sd') ||
      res.data.assets[0]
    if (avatarAsset?.value) {
      avatarResults.set(m.nameKey, avatarAsset.value)
    }
  })

  await runBatched(equipTargets, async (m) => {
    const res = await fetchBlizzardJson(
      `${apiBase}/profile/wow/character/${encodeURIComponent(m.slug)}/equipment?namespace=${namespace}&locale=es_ES`,
      token,
    )
    if (!res.ok || !res.data) {
      if (res.status === 404) api404Members.set(m.nameKey, m)
      return
    }
    const snap = parseEquipmentSnapshot(res.data)
    if (Object.keys(snap).length > 0) {
      equipResults.set(m.nameKey, snap)
    }
  })

  await runBatched(statsTargets, async (m) => {
    const res = await fetchBlizzardJson(
      `${apiBase}/profile/wow/character/${encodeURIComponent(m.slug)}/statistics?namespace=${namespace}&locale=es_ES`,
      token,
    )
    if (!res.ok || !res.data) {
      if (res.status === 404) api404Members.set(m.nameKey, m)
      return
    }
    const parsedStats = parseCharacterStats(res.data)
    if (parsedStats) {
      statsResults.set(m.nameKey, parsedStats)
    }
  })

  await runBatched(talentsTargets, async (m) => {
    const res = await fetchBlizzardJson(
      `${apiBase}/profile/wow/character/${encodeURIComponent(m.slug)}/specializations?namespace=${namespace}&locale=es_ES`,
      token,
    )
    if (!res.ok || !res.data) {
      if (res.status === 404) api404Members.set(m.nameKey, m)
      return
    }
    const parsedTalents = parseSpecializationsSnapshot(res.data, m.className)
    if (parsedTalents) {
      talentsResults.set(m.nameKey, parsedTalents)
    }
  })

  // 6) Fallback a la Armería Web oficial de Blizzard para personajes que dieron 404 en la API OAuth
  if (api404Members.size > 0) {
    const fallbackTargets = [...api404Members.values()].slice(0, 4)
    await runBatched(fallbackTargets, async (m) => {
      const web = await fetchBlizzardWebArmoryDetail(region, m.slug, m.className, syncedAt)
      if (!web) return
      if (web.professions && Object.keys(web.professions).length > 0) {
        profResults.set(m.nameKey, web.professions)
      }
      if (web.avatarUrl) {
        avatarResults.set(m.nameKey, web.avatarUrl)
      }
      if (web.equipment && Object.keys(web.equipment).length > 0) {
        equipResults.set(m.nameKey, web.equipment)
      }
      if (web.stats) {
        statsResults.set(m.nameKey, web.stats)
      }
      if (web.talents) {
        talentsResults.set(m.nameKey, web.talents)
      }
    })
  }

  // Guardar todos los personajes del roster + crónicas nuevas en D1
  const statements = []
  const newChronicles = []

  for (const m of rosterMembers) {
    const prev = m.existing
    let prevProfs
    try {
      prevProfs = JSON.parse(prev?.professions_json || '{}') || {}
    } catch {
      prevProfs = {}
    }
    let prevEquip
    try {
      prevEquip = JSON.parse(prev?.equipment_json || '{}') || {}
    } catch {
      prevEquip = {}
    }
    let prevStats
    try {
      prevStats = JSON.parse(prev?.stats_json || '{}') || {}
    } catch {
      prevStats = {}
    }
    let prevTalents
    try {
      prevTalents = JSON.parse(prev?.talents_json || '{}') || {}
    } catch {
      prevTalents = {}
    }
    let prevRecent
    try {
      prevRecent = JSON.parse(prev?.recent_events_json || '[]') || []
    } catch {
      prevRecent = []
    }

    const nextProfs = profResults.has(m.nameKey) ? profResults.get(m.nameKey) : prevProfs
    const nextEquip = equipResults.has(m.nameKey) ? equipResults.get(m.nameKey) : prevEquip
    const nextStats = statsResults.has(m.nameKey) ? statsResults.get(m.nameKey) : prevStats
    const nextTalents = talentsResults.has(m.nameKey) ? talentsResults.get(m.nameKey) : prevTalents
    const nextRole =
      nextTalents?.role || prev?.role || inferCharacterRole(m.className, nextTalents?.groups?.[0]?.trees || [])
    const nextAvatar = avatarResults.get(m.nameKey) || prev?.avatar_url || ''
    const nextLevel = Math.max(m.level, Number(prev?.level || 0))
    const prevOwner = prev?.owner_user_id || ''

    // Detectar hitos nuevos para Crónicas
    const charChronicles = buildCharacterChronicleEntries(
      { ...m, nextAvatar },
      prev,
      nextProfs,
      nextEquip,
      syncedAt,
      hadPriorGuildSync,
    )
    for (const c of charChronicles) {
      newChronicles.push(c)
      prevRecent.unshift({
        id: c.id,
        type: c.category,
        summary: c.content,
        postedAt: c.posted_at,
      })
    }
    const trimmedRecent = prevRecent.slice(0, 12)

    // Solo avanzar updated_at cuando realmente se consultaron profesiones o equipo de este PJ,
    // para que la rotación por antigüedad recorra TODOS los miembros de la hermandad sin dejar rezagados.
    const wasDeepSynced = profResults.has(m.nameKey) || equipResults.has(m.nameKey)
    const nextUpdatedAt = wasDeepSynced
      ? syncedAt
      : prev?.updated_at || '1970-01-01T00:00:00.000Z'

    statements.push(
      env.DB.prepare(
        `INSERT INTO tracked_characters
          (name_key, display_name, level, avatar_url, race, class_name, guild_rank, blizzard_slug,
           professions_json, equipment_json, stats_json, talents_json, role, recent_events_json, events_count, last_seen_at, owner_user_id, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(name_key) DO UPDATE SET
          display_name = excluded.display_name,
          level = MAX(tracked_characters.level, excluded.level),
          avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE tracked_characters.avatar_url END,
          race = CASE WHEN excluded.race != '' THEN excluded.race ELSE tracked_characters.race END,
          class_name = CASE WHEN excluded.class_name != '' THEN excluded.class_name ELSE tracked_characters.class_name END,
          guild_rank = excluded.guild_rank,
          blizzard_slug = excluded.blizzard_slug,
          professions_json = excluded.professions_json,
          equipment_json = excluded.equipment_json,
          stats_json = excluded.stats_json,
          talents_json = excluded.talents_json,
          role = CASE WHEN excluded.role != '' THEN excluded.role ELSE tracked_characters.role END,
          recent_events_json = excluded.recent_events_json,
          events_count = excluded.events_count,
          last_seen_at = excluded.last_seen_at,
          updated_at = excluded.updated_at`,
      ).bind(
        m.nameKey,
        m.displayName,
        nextLevel,
        nextAvatar,
        m.race,
        m.className,
        m.guildRank,
        m.slug,
        JSON.stringify(nextProfs),
        JSON.stringify(nextEquip),
        JSON.stringify(nextStats),
        JSON.stringify(nextTalents),
        nextRole,
        JSON.stringify(trimmedRecent),
        Math.max(Number(prev?.events_count || 0), trimmedRecent.length),
        syncedAt,
        prevOwner,
        nextUpdatedAt,
      ),
    )
  }

  // Si todavía solo había crónicas de ejemplo (seed-log-%), reemplazamos con un resumen inaugural real de STARBOMB
  const realLogCountRow = await env.DB.prepare(
    "SELECT COUNT(*) as total FROM discord_logs WHERE id NOT LIKE 'seed-log-%'",
  ).first()
  const hasRealLogs = Number(realLogCountRow?.total || 0) > 0

  if (!hasRealLogs && newChronicles.length === 0 && rosterMembers.length > 0) {
    const sortedHighlight = [...rosterMembers].sort((a, b) => b.level - a.level).slice(0, 6)
    const baseTime = Date.now()
    sortedHighlight.forEach((m, idx) => {
      const nextAvatar = avatarResults.get(m.nameKey) || m.existing?.avatar_url || ''
      const profsObj = profResults.get(m.nameKey) || (() => {
        try { return JSON.parse(m.existing?.professions_json || '{}') || {} } catch { return {} }
      })()
      const equipObj = equipResults.get(m.nameKey) || (() => {
        try { return JSON.parse(m.existing?.equipment_json || '{}') || {} } catch { return {} }
      })()
      const topProfs = Object.values(profsObj)
        .sort((a, b) => b.skill - a.skill)
        .slice(0, 2)
        .map((p) => `${p.name} ${p.skill}/${p.maxSkill}`)
        .join(' · ')
      const notableGear = Object.values(equipObj)
        .filter((it) => (QUALITY_RANK[it.quality] ?? 0) >= 3)
        .slice(0, 2)
        .map((it) => `[[item:${it.id}|${it.quality}|${it.name}]]`)
        .join(', ')

      const parts = [
        `Nivel ${m.level} (${[m.race, m.className].filter(Boolean).join(' · ')})`,
        topProfs ? `Profesiones destacadas: ${topProfs}` : '',
        notableGear ? `Equipo notable: ${notableGear}` : '',
      ].filter(Boolean)

      newChronicles.push({
        id: `blz-init-${m.nameKey.replace(/[^a-z0-9]+/g, '-')}`,
        author_name: 'Blizzard · WoW Forever',
        author_avatar: nextAvatar,
        character_tag: m.displayName,
        category: notableGear ? 'equipo' : 'progreso',
        content: parts.join('\n'),
        channel_name: 'WoW Forever · EU-RP',
        posted_at: new Date(baseTime - idx * 60000).toISOString(),
      })
    })
  }

  for (const ch of newChronicles) {
    statements.push(
      env.DB.prepare(
        `INSERT OR IGNORE INTO discord_logs
          (id, author_name, author_avatar, character_tag, category, content, attachments_json, channel_name, posted_at, synced_at)
         VALUES (?, ?, ?, ?, ?, ?, '[]', ?, ?, ?)`,
      ).bind(
        ch.id,
        ch.author_name,
        ch.author_avatar,
        ch.character_tag,
        ch.category,
        ch.content,
        ch.channel_name,
        ch.posted_at,
        syncedAt,
      ),
    )
  }

  if (newChronicles.length > 0) {
    statements.push(env.DB.prepare("DELETE FROM discord_logs WHERE id LIKE 'seed-log-%'"))
  }

  statements.push(
    env.DB.prepare(
      "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('last_guild_sync', ?)",
    ).bind(syncedAt),
    env.DB.prepare(
      "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('guild_sync_source', ?)",
    ).bind(`Blizzard API · ${rosterRes.data.guild?.name || 'STARBOMB'} (EU-RP)`),
  )

  if (statements.length > 0) {
    await env.DB.batch(statements)
  }

  return {
    synced: true,
    guildName: rosterRes.data.guild?.name || 'STARBOMB',
    membersCount: rosterMembers.length,
    professionsFetched: profResults.size,
    avatarsFetched: avatarResults.size,
    equipmentFetched: equipResults.size,
    chroniclesCreated: newChronicles.length,
    syncedAt,
  }
}

/**
 * Convierte un valor de texto ("1g 25s", "1o 25p", "1.5g", "2500" en cobre) a entero en cobre.
 */
export function parseCopperValue(raw) {
  if (typeof raw === 'number' && Number.isFinite(raw)) {
    return Math.max(0, Math.round(raw))
  }
  const str = String(raw || '')
    .trim()
    .toLowerCase()
  if (!str) return 0

  if (/[ogpsc]/.test(str)) {
    let total = 0
    const gMatch = str.match(/(\d+(?:[.,]\d+)?)\s*[og]/)
    const sMatch = str.match(/(\d+(?:[.,]\d+)?)\s*[ps]/)
    const cMatch = str.match(/(\d+(?:[.,]\d+)?)\s*c/)
    if (gMatch) total += Math.round(Number(gMatch[1].replace(',', '.')) * 10000)
    if (sMatch) total += Math.round(Number(sMatch[1].replace(',', '.')) * 100)
    if (cMatch) total += Math.round(Number(cMatch[1].replace(',', '.')))
    return Math.max(0, total)
  }

  const numeric = Number(str.replace(/[^\d.]/g, ''))
  return Number.isFinite(numeric) && numeric > 0 ? Math.round(numeric) : 0
}

function normalizeName(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/**
 * Parsea líneas pegadas manualmente o exportadas desde Auctionator / CSV:
 * Formatos aceptados por línea:
 *   "2447:250" | "2447;2p 50c" | "Flor de paz; 3p" | "Flor de paz = 1o 20p"
 */
export function parseBulkPriceText(rawText) {
  const byName = new Map()
  for (const meta of Object.values(REAGENTS)) {
    if (!meta.vendor) {
      byName.set(normalizeName(meta.name), meta.id)
    }
  }

  const updates = []
  const lines = String(rawText || '').split(/\r?\n/)
  for (const line of lines) {
    const clean = line.trim()
    if (!clean || clean.startsWith('#')) continue
    const parts = clean.split(/[;:=,\t]+/).map((p) => p.trim()).filter(Boolean)
    if (parts.length < 2) continue

    const keyPart = parts[0]
    const valuePart = parts.slice(1).join(' ')
    const copper = parseCopperValue(valuePart)
    if (copper <= 0 || copper > 99999999) continue

    let itemId = null
    if (/^\d+$/.test(keyPart)) {
      const candidate = Number(keyPart)
      if (TRACKED_AH_IDS.has(candidate)) itemId = candidate
    } else {
      const found = byName.get(normalizeName(keyPart))
      if (found) itemId = found
    }

    if (itemId) {
      updates.push({ itemId, priceCopper: copper })
    }
  }
  return updates
}

/**
 * Consulta las profesiones y sus `known_recipes` en vivo desde Blizzard API (WoW Forever)
 * para un personaje puntual cuando todavía no tiene sus recetas cacheadas en D1.
 */
export async function fetchCharacterProfessionsRecipes(env, slug) {
  if (!isBlizzardConfigured(env) || !slug) return null
  const token = await getBlizzardAccessToken(env)
  if (!token) return null

  const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
  const apiBase = `https://${region}.api.blizzard.com`
  const namespace = `profile-forever-${region}`
  const res = await fetchBlizzardJson(
    `${apiBase}/profile/wow/character/${encodeURIComponent(slug)}/professions?namespace=${namespace}`,
    token,
  )
  if (!res.ok || !res.data) return null

  const syncedAt = new Date().toISOString()
  const allEntries = [
    ...(Array.isArray(res.data.primaries) ? res.data.primaries : []),
    ...(Array.isArray(res.data.secondaries) ? res.data.secondaries : []),
  ]
  const profMap = {}
  for (const entry of allEntries) {
    const mapped = mapBlizzardProfession(entry, syncedAt)
    if (mapped) profMap[mapped.id] = mapped
  }
  return profMap
}

/**
 * Resuelve en español (`es_ES`) el nombre, ítem crafteado y materiales exactos de una lista de recetas
 * usando caché permanente en la tabla D1 `recipe_catalog` + Blizzard static-forever-eu para las faltantes.
 */
export async function resolveRecipeCatalogEs(env, db, rawRecipes = []) {
  const list = Array.isArray(rawRecipes) ? rawRecipes : []
  if (list.length === 0) return []

  const ids = [...new Set(list.map((r) => Number(r?.id || 0)).filter((id) => id > 0))]
  const cachedById = new Map()

  // Leer caché en lotes de 80 (límite de parámetros SQLite/D1)
  for (let i = 0; i < ids.length; i += 80) {
    const chunk = ids.slice(i, i + 80)
    const placeholders = chunk.map(() => '?').join(',')
    try {
      const { results } = await db
        .prepare(
          `SELECT recipe_id, name_es, crafted_item_id, reagents_json
           FROM recipe_catalog
           WHERE recipe_id IN (${placeholders})`,
        )
        .bind(...chunk)
        .all()
      for (const row of results || []) {
        let reagents = []
        try {
          reagents = JSON.parse(row.reagents_json || '[]')
        } catch {
          reagents = []
        }
        cachedById.set(Number(row.recipe_id), {
          name_es: row.name_es || '',
          crafted_item_id: Number(row.crafted_item_id || 0),
          reagents,
        })
      }
    } catch {
      // Si la tabla todavía no existe, continuamos sin bloquear
    }
  }

  // Resolver hasta 45 recetas faltantes desde Blizzard static-forever-eu en paralelo
  const missingIds = ids.filter((id) => !cachedById.has(id)).slice(0, 45)
  if (missingIds.length > 0 && isBlizzardConfigured(env)) {
    const token = await getBlizzardAccessToken(env)
    if (token) {
      const region = String(env.BLIZZARD_REGION || 'eu').trim().toLowerCase()
      const apiBase = `https://${region}.api.blizzard.com`
      const staticNs = `static-forever-${region}`
      const nowIso = new Date().toISOString()

      for (let i = 0; i < missingIds.length; i += 10) {
        const batch = missingIds.slice(i, i + 10)
        await Promise.all(
          batch.map(async (rid) => {
            const res = await fetchBlizzardJson(
              `${apiBase}/data/wow/recipe/${rid}?namespace=${staticNs}&locale=es_ES`,
              token,
            )
            if (!res.ok || !res.data) return
            const nameEs = String(res.data.name || '').trim()
            const craftedItemId = Number(res.data.crafted_item?.id || 0)
            const reagents = (Array.isArray(res.data.reagents) ? res.data.reagents : [])
              .map((rg) => ({
                id: Number(rg?.reagent?.id || 0),
                name: String(rg?.reagent?.name || '').trim(),
                qty: Math.max(1, Number(rg?.quantity || 1)),
              }))
              .filter((rg) => rg.name)
            cachedById.set(rid, { name_es: nameEs, crafted_item_id: craftedItemId, reagents })
            try {
              await db
                .prepare(
                  `INSERT OR REPLACE INTO recipe_catalog (recipe_id, name_es, crafted_item_id, reagents_json, updated_at)
                   VALUES (?, ?, ?, ?, ?)`,
                )
                .bind(rid, nameEs, craftedItemId, JSON.stringify(reagents), nowIso)
                .run()
            } catch {
              // No bloquear si falla el cacheo individual
            }
          }),
        )
      }
    }
  }

  return list
    .map((r) => {
      const rid = Number(r?.id || 0)
      const cat = cachedById.get(rid)
      return {
        id: rid,
        name: cat?.name_es || String(r?.name || '').trim(),
        name_en: String(r?.name || '').trim(),
        crafted_item_id: cat?.crafted_item_id || 0,
        reagents: cat?.reagents || [],
      }
    })
    .filter((r) => r.id > 0 && r.name)
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
}
