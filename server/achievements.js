import {
  ACHIEVEMENTS,
  ACHIEVEMENTS_BY_ID,
  PRIMARY_PROFESSION_IDS,
  SECONDARY_SURVIVAL_IDS,
  TIER_0_ITEM_IDS,
  TIER_05_ITEM_IDS,
  TOTAL_ACHIEVEMENT_POINTS,
} from '../src/lib/achievements.js'
import { normalizeCharacterKey } from './tracker.js'

const QUALITY_RANK = {
  POOR: 0,
  COMMON: 1,
  UNCOMMON: 2,
  RARE: 3,
  EPIC: 4,
  LEGENDARY: 5,
}

/**
 * Evaluador puro de progreso de logros para una cuenta (suma todos los PJs vinculados,
 * libros, capítulos, addons aprobados e ítems T0 / T0.5 / Épicos vistos).
 */
export function evaluateAccountProgress({
  characters = [],
  books = [],
  publishedChapters = 0,
  approvedAddons = 0,
  seenItemIds = new Set(),
}) {
  // 1) Niveles
  let maxLevel = 0
  let maxLevelChar = ''
  let chars25Plus = 0
  for (const ch of characters) {
    const lv = Number(ch.level || 0)
    if (lv > maxLevel) {
      maxLevel = lv
      maxLevelChar = ch.display_name || ch.name || ''
    }
    if (lv >= 25) chars25Plus += 1
  }

  // 2) Profesiones (mejor skill por profesión en toda la cuenta)
  const bestProfById = new Map()
  let maxProfSkill = 0
  let maxProfChar = ''
  for (const ch of characters) {
    const chName = ch.display_name || ch.name || ''
    for (const pr of ch.professions || []) {
      const id = String(pr.id || '').toLowerCase()
      const skill = Number(pr.skill || 0)
      if (!id || skill <= 0) continue
      if (skill > maxProfSkill) {
        maxProfSkill = skill
        maxProfChar = chName
      }
      const prev = bestProfById.get(id)
      if (!prev || skill > prev.skill) {
        bestProfById.set(id, { id, skill, charName: chName })
      }
    }
  }

  let primaryAt300 = 0
  let distinctAt150 = 0
  for (const [id, info] of bestProfById.entries()) {
    if (info.skill >= 150) distinctAt150 += 1
    if (PRIMARY_PROFESSION_IDS.has(id) && info.skill >= 300) primaryAt300 += 1
  }
  const survivalAt225 = SECONDARY_SURVIVAL_IDS.filter(
    (id) => (bestProfById.get(id)?.skill || 0) >= 225,
  ).length
  const survivalAt300 = SECONDARY_SURVIVAL_IDS.filter(
    (id) => (bestProfById.get(id)?.skill || 0) >= 300,
  ).length

  // 3) Equipamiento y conjuntos (T0, T0.5, Épico, Raro, Verde, Encantamientos)
  let bestUncommonPlus = 0
  let bestUncommonChar = ''
  let bestRarePlus = 0
  let bestRareChar = ''
  let bestEnchants = 0
  let bestEnchantsChar = ''
  let epicCount = 0
  let epicChar = ''

  const allSeen = new Set(seenItemIds)
  for (const ch of characters) {
    const chName = ch.display_name || ch.name || ''
    const equip = ch.equipment || {}
    let unc = 0
    let rare = 0
    let enc = 0
    for (const it of Object.values(equip)) {
      if (!it || !it.id) continue
      const itemId = Number(it.id)
      const qRank = QUALITY_RANK[String(it.quality || 'COMMON').toUpperCase()] ?? 1
      if (qRank >= 2) unc += 1
      if (qRank >= 3) rare += 1
      if (qRank >= 4) {
        epicCount += 1
        if (!epicChar) epicChar = chName
      }
      if (Array.isArray(it.enchants) && it.enchants.length > 0) enc += 1
      if (TIER_0_ITEM_IDS.has(itemId) || TIER_05_ITEM_IDS.has(itemId) || qRank >= 4) {
        allSeen.add(itemId)
      }
    }
    if (unc > bestUncommonPlus) {
      bestUncommonPlus = unc
      bestUncommonChar = chName
    }
    if (rare > bestRarePlus) {
      bestRarePlus = rare
      bestRareChar = chName
    }
    if (enc > bestEnchants) {
      bestEnchants = enc
      bestEnchantsChar = chName
    }
  }

  let t0Count = 0
  let t05Count = 0
  for (const itemId of allSeen) {
    if (TIER_0_ITEM_IDS.has(itemId)) t0Count += 1
    if (TIER_05_ITEM_IDS.has(itemId)) t05Count += 1
  }

  const primaryBookChar = books[0]?.name || maxLevelChar || ''

  const checks = {
    'lvl-15': { current: maxLevel, characterName: maxLevelChar },
    'lvl-30': { current: maxLevel, characterName: maxLevelChar },
    'lvl-45': { current: maxLevel, characterName: maxLevelChar },
    'lvl-60': { current: maxLevel, characterName: maxLevelChar },
    'alts-2': { current: chars25Plus, characterName: maxLevelChar },

    'prof-75': { current: maxProfSkill, characterName: maxProfChar },
    'prof-150': { current: maxProfSkill, characterName: maxProfChar },
    'prof-225': { current: maxProfSkill, characterName: maxProfChar },
    'prof-300': { current: maxProfSkill, characterName: maxProfChar },
    'prof-dual-300': { current: primaryAt300, characterName: maxProfChar },
    'prof-survival-225': { current: survivalAt225, characterName: maxProfChar },
    'prof-survival-300': { current: survivalAt300, characterName: maxProfChar },
    'prof-poly-4': { current: distinctAt150, characterName: maxProfChar },

    // Maestrías individuales 300/300 (cuentan todos los personajes/alters de la cuenta)
    'prof-300-alchemy': { current: bestProfById.get('alchemy')?.skill || 0, characterName: bestProfById.get('alchemy')?.charName || '' },
    'prof-300-blacksmithing': { current: bestProfById.get('blacksmithing')?.skill || 0, characterName: bestProfById.get('blacksmithing')?.charName || '' },
    'prof-300-engineering': { current: bestProfById.get('engineering')?.skill || 0, characterName: bestProfById.get('engineering')?.charName || '' },
    'prof-300-enchanting': { current: bestProfById.get('enchanting')?.skill || 0, characterName: bestProfById.get('enchanting')?.charName || '' },
    'prof-300-tailoring': { current: bestProfById.get('tailoring')?.skill || 0, characterName: bestProfById.get('tailoring')?.charName || '' },
    'prof-300-leatherworking': { current: bestProfById.get('leatherworking')?.skill || 0, characterName: bestProfById.get('leatherworking')?.charName || '' },
    'prof-300-cooking': { current: bestProfById.get('cooking')?.skill || 0, characterName: bestProfById.get('cooking')?.charName || '' },
    'prof-300-firstaid': { current: bestProfById.get('firstaid')?.skill || 0, characterName: bestProfById.get('firstaid')?.charName || '' },
    'prof-300-fishing': { current: bestProfById.get('fishing')?.skill || 0, characterName: bestProfById.get('fishing')?.charName || '' },
    'prof-300-herbalism': { current: bestProfById.get('herbalism')?.skill || 0, characterName: bestProfById.get('herbalism')?.charName || '' },
    'prof-300-mining': { current: bestProfById.get('mining')?.skill || 0, characterName: bestProfById.get('mining')?.charName || '' },
    'prof-300-skinning': { current: bestProfById.get('skinning')?.skill || 0, characterName: bestProfById.get('skinning')?.charName || '' },

    'gear-uncommon-all': { current: bestUncommonPlus, characterName: bestUncommonChar },
    'gear-rare-8': { current: bestRarePlus, characterName: bestRareChar },
    'gear-epic-1': { current: epicCount > 0 ? 1 : 0, characterName: epicChar },
    'gear-enchant-3': { current: bestEnchants, characterName: bestEnchantsChar },
    'gear-t0-4': { current: t0Count, characterName: maxLevelChar },
    'gear-t0-8': { current: t0Count, characterName: maxLevelChar },
    'gear-t05-4': { current: t05Count, characterName: maxLevelChar },
    'gear-t05-8': { current: t05Count, characterName: maxLevelChar },

    'rp-book-1': { current: books.length, characterName: primaryBookChar },
    'rp-chap-3': { current: publishedChapters, characterName: primaryBookChar },
    'rp-chap-10': {
      current: books.length >= 2 ? 10 : publishedChapters,
      characterName: primaryBookChar,
    },
    'guild-addon-1': { current: approvedAddons, characterName: maxLevelChar },
  }

  const progressMap = {}
  for (const ach of ACHIEVEMENTS) {
    if (ach.manual) continue
    const res = checks[ach.id] || { current: 0, characterName: '' }
    const current = Math.min(ach.target, Math.max(0, Number(res.current || 0)))
    progressMap[ach.id] = {
      current,
      target: ach.target,
      satisfied: Number(res.current || 0) >= ach.target,
      characterName: res.characterName || '',
    }
  }

  return progressMap
}

/**
 * Sincroniza logros automáticos en D1 para todas las cuentas de miembros activos
 * y devuelve el ranking + detalle completo de logros por cuenta.
 */
export async function syncAndLoadGuildAchievements(db, { publishChronicles = false } = {}) {
  const { results: userRows } = await db
    .prepare(
      `SELECT id, main_character_name, role, created_at
       FROM users
       WHERE role IN ('member', 'admin')
       ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, created_at ASC`,
    )
    .all()

  const { results: bookRows } = await db
    .prepare(
      `SELECT c.id, c.user_id, c.name, c.avatar_url,
              (SELECT COUNT(*) FROM book_chapters ch WHERE ch.character_id = c.id AND ch.published = 1) as chapter_count
       FROM characters c`,
    )
    .all()

  let trackedRows
  try {
    const res = await db.prepare('SELECT * FROM tracked_characters').all()
    trackedRows = res.results || []
  } catch {
    trackedRows = []
  }

  let addonRows
  try {
    const res = await db
      .prepare("SELECT submitted_by FROM addons WHERE status = 'approved' AND submitted_by != ''")
      .all()
    addonRows = res.results || []
  } catch {
    addonRows = []
  }

  let existingAchRows
  try {
    const res = await db.prepare('SELECT * FROM user_achievements ORDER BY unlocked_at DESC').all()
    existingAchRows = res.results || []
  } catch {
    existingAchRows = []
  }

  let seenItemRows
  try {
    const res = await db.prepare('SELECT user_id, item_id FROM user_seen_items').all()
    seenItemRows = res.results || []
  } catch {
    seenItemRows = []
  }

  // Indexar datos por cuenta
  const booksByUser = new Map()
  const chaptersByUser = new Map()
  const addonsByUser = new Map()
  const trackedByUser = new Map()
  const unlockedByUser = new Map()
  const seenByUser = new Map()
  const userByBookKey = new Map()
  const userByMainKey = new Map()

  for (const u of userRows || []) {
    booksByUser.set(u.id, [])
    chaptersByUser.set(u.id, 0)
    addonsByUser.set(u.id, 0)
    trackedByUser.set(u.id, [])
    unlockedByUser.set(u.id, new Map())
    seenByUser.set(u.id, new Set())
    const mainKey = normalizeCharacterKey(u.main_character_name)
    if (mainKey && !userByMainKey.has(mainKey)) userByMainKey.set(mainKey, u.id)
  }

  for (const b of bookRows || []) {
    if (!booksByUser.has(b.user_id)) continue
    booksByUser.get(b.user_id).push(b)
    chaptersByUser.set(b.user_id, (chaptersByUser.get(b.user_id) || 0) + Number(b.chapter_count || 0))
    const key = normalizeCharacterKey(b.name)
    if (key && !userByBookKey.has(key)) userByBookKey.set(key, b.user_id)
  }

  for (const a of addonRows || []) {
    if (addonsByUser.has(a.submitted_by)) {
      addonsByUser.set(a.submitted_by, (addonsByUser.get(a.submitted_by) || 0) + 1)
    }
  }

  for (const ua of existingAchRows || []) {
    if (unlockedByUser.has(ua.user_id)) {
      unlockedByUser.get(ua.user_id).set(ua.achievement_id, ua)
    }
  }

  for (const si of seenItemRows || []) {
    if (seenByUser.has(si.user_id)) {
      seenByUser.get(si.user_id).add(Number(si.item_id))
    }
  }

  const nowIso = new Date().toISOString()
  const insertStatements = []
  const newMajorChronicles = []

  // Asignar cada personaje sincronizado a su cuenta dueña y registrar ítems notables (T0 / T0.5 / Épicos)
  for (const row of trackedRows) {
    let ownerId = ''
    if (row.owner_user_id && trackedByUser.has(row.owner_user_id)) {
      ownerId = row.owner_user_id
    } else if (userByBookKey.has(row.name_key)) {
      ownerId = userByBookKey.get(row.name_key)
    } else if (userByMainKey.has(row.name_key)) {
      ownerId = userByMainKey.get(row.name_key)
    }
    if (!ownerId) continue

    let profObj
    let equipObj
    try {
      profObj = JSON.parse(row.professions_json || '{}') || {}
    } catch {
      profObj = {}
    }
    try {
      equipObj = JSON.parse(row.equipment_json || '{}') || {}
    } catch {
      equipObj = {}
    }

    const parsedChar = {
      name_key: row.name_key,
      display_name: row.display_name,
      level: Number(row.level || 0),
      avatar_url: row.avatar_url || '',
      professions: Object.values(profObj),
      equipment: equipObj,
    }
    trackedByUser.get(ownerId).push(parsedChar)

    const userSeen = seenByUser.get(ownerId)
    for (const it of Object.values(equipObj)) {
      const id = Number(it?.id || 0)
      if (!id) continue
      const qRank = QUALITY_RANK[String(it.quality || 'COMMON').toUpperCase()] ?? 1
      if ((TIER_0_ITEM_IDS.has(id) || TIER_05_ITEM_IDS.has(id) || qRank >= 4) && !userSeen.has(id)) {
        userSeen.add(id)
        insertStatements.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO user_seen_items (user_id, item_id, character_name, first_seen_at)
               VALUES (?, ?, ?, ?)`,
            )
            .bind(ownerId, id, row.display_name, nowIso),
        )
      }
    }
  }

  // Evaluar cada cuenta y persistir nuevos desbloqueos
  const membersOut = []
  let totalUnlocksGuild = 0

  for (const u of userRows || []) {
    const userTracked = trackedByUser.get(u.id) || []
    const userBooks = booksByUser.get(u.id) || []
    const publishedChapters = chaptersByUser.get(u.id) || 0
    const approvedAddons = addonsByUser.get(u.id) || 0
    const userUnlockedMap = unlockedByUser.get(u.id) || new Map()
    const hadAnyPriorUnlock = userUnlockedMap.size > 0

    const displayName =
      String(u.main_character_name || '').trim() ||
      userBooks[0]?.name ||
      userTracked[0]?.display_name ||
      'Miembro Starbomb'

    if (displayName === 'Miembro Starbomb' && userTracked.length === 0 && userBooks.length === 0) {
      continue
    }

    const progressMap = evaluateAccountProgress({
      characters: userTracked,
      books: userBooks,
      publishedChapters,
      approvedAddons,
      seenItemIds: seenByUser.get(u.id) || new Set(),
    })

    for (const ach of ACHIEVEMENTS) {
      if (ach.manual) continue
      const p = progressMap[ach.id]
      if (p?.satisfied && !userUnlockedMap.has(ach.id)) {
        const record = {
          user_id: u.id,
          achievement_id: ach.id,
          unlocked_at: nowIso,
          character_name: p.characterName || displayName,
          granted_by: '',
          note: '',
        }
        userUnlockedMap.set(ach.id, record)
        insertStatements.push(
          db
            .prepare(
              `INSERT OR IGNORE INTO user_achievements
               (user_id, achievement_id, unlocked_at, character_name, granted_by, note)
               VALUES (?, ?, ?, ?, '', '')`,
            )
            .bind(u.id, ach.id, nowIso, record.character_name),
        )

        if (publishChronicles && hadAnyPriorUnlock && ach.major) {
          const avatar = userTracked.find((c) => c.avatar_url)?.avatar_url || userBooks[0]?.avatar_url || ''
          newMajorChronicles.push({
            id: `ach-${u.id.slice(0, 8)}-${ach.id}-${Date.now().toString(36)}`,
            author_name: 'Logros · Starbomb',
            author_avatar: avatar,
            character_tag: record.character_name || displayName,
            category: 'progreso',
            content: `¡Desbloqueó el logro «${ach.title}» (${ach.points} pts)!\n${ach.description}`,
            posted_at: nowIso,
          })
        }
      }
    }

    // Calcular puntaje total y ordenar últimos desbloqueos
    let points = 0
    let unlockedCount = 0
    let featsCount = 0
    const unlockedObj = {}
    const recentUnlocks = []

    for (const [achId, rec] of userUnlockedMap.entries()) {
      const def = ACHIEVEMENTS_BY_ID[achId]
      if (!def) continue
      unlockedObj[achId] = {
        unlocked_at: rec.unlocked_at,
        character_name: rec.character_name || '',
        granted_by: rec.granted_by || '',
        note: rec.note || '',
      }
      if (def.manual) {
        featsCount += 1
      } else {
        unlockedCount += 1
        points += def.points || 0
      }
      recentUnlocks.push({
        achievement_id: achId,
        title: def.title,
        icon: def.icon,
        points: def.points || 0,
        manual: Boolean(def.manual),
        unlocked_at: rec.unlocked_at,
        character_name: rec.character_name || '',
      })
    }

    recentUnlocks.sort((a, b) => String(b.unlocked_at).localeCompare(String(a.unlocked_at)))
    totalUnlocksGuild += unlockedCount + featsCount

    const avatarUrl =
      userTracked.find((c) => c.avatar_url)?.avatar_url || userBooks[0]?.avatar_url || ''

    membersOut.push({
      id: u.id,
      display_name: displayName,
      role: u.role,
      avatar_url: avatarUrl,
      character_count: userTracked.length || userBooks.length,
      points,
      unlocked_count: unlockedCount,
      feats_count: featsCount,
      unlocked: unlockedObj,
      progress: progressMap,
      recent_unlocks: recentUnlocks.slice(0, 5),
    })
  }

  for (const c of newMajorChronicles) {
    insertStatements.push(
      db
        .prepare(
          `INSERT OR IGNORE INTO discord_logs
           (id, author_name, author_avatar, character_tag, category, content, attachments_json, channel_name, posted_at)
           VALUES (?, ?, ?, ?, ?, ?, '[]', 'WoW Forever · EU-RP', ?)`,
        )
        .bind(c.id, c.author_name, c.author_avatar, c.character_tag, c.category, c.content, c.posted_at),
    )
  }

  if (insertStatements.length > 0) {
    try {
      await db.batch(insertStatements)
    } catch (err) {
      console.error(JSON.stringify({ event: 'achievements_persist_error', error: String(err) }))
    }
  }

  membersOut.sort(
    (a, b) =>
      b.points - a.points ||
      b.feats_count - a.feats_count ||
      a.display_name.localeCompare(b.display_name, 'es'),
  )

  const standardCount = ACHIEVEMENTS.filter((a) => !a.manual).length

  return {
    members: membersOut,
    summary: {
      totalPointsPossible: TOTAL_ACHIEVEMENT_POINTS,
      standardCount,
      featsTotal: ACHIEVEMENTS.length - standardCount,
      totalUnlocksGuild,
      membersCount: membersOut.length,
    },
  }
}

/**
 * Lectura ultra-liviana de puntos y conteo de logros por cuenta para /api/members.
 */
export async function loadAchievementTotalsByUser(db) {
  const map = new Map()
  try {
    const { results } = await db.prepare('SELECT user_id, achievement_id FROM user_achievements').all()
    for (const row of results || []) {
      const def = ACHIEVEMENTS_BY_ID[row.achievement_id]
      if (!def) continue
      const prev = map.get(row.user_id) || { points: 0, unlockedCount: 0, featsCount: 0 }
      if (def.manual) {
        prev.featsCount += 1
      } else {
        prev.unlockedCount += 1
        prev.points += def.points || 0
      }
      map.set(row.user_id, prev)
    }
  } catch {
    // Tabla aún no inicializada
  }
  return map
}

/**
 * Arma una vista previa de logros para personajes del roster que aún no están
 * vinculados a una cuenta web, evaluando su nivel, profesiones y equipo actuales.
 */
export function buildCharacterPreviewAchievements(charObj) {
  const progressMap = evaluateAccountProgress({
    characters: [charObj],
    books: [],
    publishedChapters: 0,
    approvedAddons: 0,
    seenItemIds: new Set(),
  })

  const standardCount = ACHIEVEMENTS.filter((a) => !a.manual).length
  let points = 0
  let unlockedCount = 0
  const unlockedList = []

  for (const ach of ACHIEVEMENTS) {
    if (ach.manual) continue
    if (progressMap[ach.id]?.satisfied) {
      unlockedCount += 1
      points += ach.points || 0
      unlockedList.push({
        id: ach.id,
        title: ach.title,
        description: ach.description,
        icon: ach.icon,
        points: ach.points || 0,
        manual: false,
        unlocked_at: null,
        character_name: charObj.display_name || '',
      })
    }
  }

  return {
    isAccount: false,
    ownerId: '',
    points,
    totalPointsPossible: TOTAL_ACHIEVEMENT_POINTS,
    unlockedCount,
    standardCount,
    featsCount: 0,
    unlockedList,
  }
}
