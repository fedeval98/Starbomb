// Parser para mensajes de "Dreamer's WoW Forever Tracker" (y logs similares de Discord)
// Extrae automáticamente nivel, profesiones (con skill actual/máximo), avatar oficial 3D de WoW Forever y línea de eventos.

const PROFESSION_ALIASES = {
  alchemy: { id: 'alchemy', label: 'Alquimia', guideId: 'alchemy' },
  alquimia: { id: 'alchemy', label: 'Alquimia', guideId: 'alchemy' },
  blacksmithing: { id: 'blacksmithing', label: 'Herrería', guideId: 'blacksmithing' },
  herreria: { id: 'blacksmithing', label: 'Herrería', guideId: 'blacksmithing' },
  engineering: { id: 'engineering', label: 'Ingeniería', guideId: 'engineering' },
  ingenieria: { id: 'engineering', label: 'Ingeniería', guideId: 'engineering' },
  enchanting: { id: 'enchanting', label: 'Encantamiento', guideId: 'enchanting' },
  encantamiento: { id: 'enchanting', label: 'Encantamiento', guideId: 'enchanting' },
  tailoring: { id: 'tailoring', label: 'Sastrería', guideId: 'tailoring' },
  sastreria: { id: 'tailoring', label: 'Sastrería', guideId: 'tailoring' },
  leatherworking: { id: 'leatherworking', label: 'Peletería', guideId: 'leatherworking' },
  peleteria: { id: 'leatherworking', label: 'Peletería', guideId: 'leatherworking' },
  herbalism: { id: 'herbalism', label: 'Herboristería', guideId: 'herbalism' },
  herboristeria: { id: 'herbalism', label: 'Herboristería', guideId: 'herbalism' },
  mining: { id: 'mining', label: 'Minería', guideId: 'mining' },
  mineria: { id: 'mining', label: 'Minería', guideId: 'mining' },
  skinning: { id: 'skinning', label: 'Desuello', guideId: 'skinning' },
  desuello: { id: 'skinning', label: 'Desuello', guideId: 'skinning' },
  cooking: { id: 'cooking', label: 'Cocina', guideId: 'cooking' },
  cocina: { id: 'cooking', label: 'Cocina', guideId: 'cooking' },
  'first aid': { id: 'firstaid', label: 'Primeros Auxilios', guideId: 'firstaid' },
  'primeros auxilios': { id: 'firstaid', label: 'Primeros Auxilios', guideId: 'firstaid' },
  fishing: { id: 'fishing', label: 'Pesca', guideId: '' },
  pesca: { id: 'fishing', label: 'Pesca', guideId: '' },
}

export function normalizeCharacterKey(name) {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

export function stripAnsi(text) {
  return String(text || '').replace(/\x1b\[[0-9;]*m/g, '')
}

function cleanCharacterName(raw) {
  return String(raw || '')
    .replace(/\*\*/g, '')
    .replace(/\(<@!?\d+>\)/g, '')
    .replace(/\(@[^)]+\)/g, '')
    .replace(/<@!?\d+>/g, '')
    .replace(/\s+/g, ' ')
    .trim()
}

function inferMaxBracket(skill) {
  if (skill <= 75) return 75
  if (skill <= 150) return 150
  if (skill <= 225) return 225
  return 300
}

function resolveProfession(rawName) {
  const key = normalizeCharacterKey(rawName)
  if (PROFESSION_ALIASES[key]) return PROFESSION_ALIASES[key]
  const clean = String(rawName || '').trim()
  return {
    id: key.replace(/[^a-z0-9]+/g, '-'),
    label: clean,
    guideId: '',
  }
}

function parseProfessionsFromText(rawText) {
  const clean = stripAnsi(rawText).replace(/```[a-z]*\s*/gi, '').replace(/```/g, '')
  const lines = clean.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  const professions = []

  // Patrón principal de Dreamer's Tracker: "Blacksmithing 205 → 214 (+9)" seguido por "████▒░ 214/225"
  const progressRx =
    /^([A-Za-zÀ-ÿ ]{3,28}?)\s+(\d{1,3})\s*(?:→|->|=>|a)\s*(\d{1,3})(?:\s*\(\+(\d{1,3})\))?/i
  const ratioRx = /(\d{1,3})\s*\/\s*(\d{2,3})/

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]
    if (/before\s+gain\s+to\s+maximum/i.test(line)) continue
    const match = line.match(progressRx)
    if (!match) continue

    const rawProf = match[1].trim()
    const fromSkill = Number.parseInt(match[2], 10)
    const toSkill = Number.parseInt(match[3], 10)
    const gain = match[4] ? Number.parseInt(match[4], 10) : Math.max(0, toSkill - fromSkill)

    if (!Number.isFinite(toSkill) || toSkill <= 0 || toSkill > 450) continue

    let maxSkill = inferMaxBracket(toSkill)
    const nextLine = lines[i + 1] || ''
    const ratioMatch = nextLine.match(ratioRx)
    if (ratioMatch) {
      const parsedMax = Number.parseInt(ratioMatch[2], 10)
      if (parsedMax >= toSkill && parsedMax <= 450) {
        maxSkill = parsedMax
      }
    }

    const meta = resolveProfession(rawProf)
    professions.push({
      id: meta.id,
      name: meta.label,
      guideId: meta.guideId,
      fromSkill,
      skill: toSkill,
      maxSkill,
      gain,
    })
  }

  return professions
}

/**
 * Parsea un mensaje crudo de la API de Discord (con embeds) o un registro ya guardado en discord_logs.
 * Devuelve null si no es un mensaje del tracker de progreso WoW: Forever.
 */
export function parseTrackerMessage(msg) {
  if (!msg) return null

  const postedAt = msg.timestamp || msg.posted_at || new Date().toISOString()
  const messageId = String(msg.id || '')

  // Extraer título, descripción y thumbnail desde embeds (API Discord) o texto plano (discord_logs)
  const embeds = Array.isArray(msg.embeds) ? msg.embeds : []
  const dataEmbed =
    embeds.find((e) => e && (e.title || e.description)) || null

  const title = stripAnsi(dataEmbed?.title || '')
  const description = stripAnsi(dataEmbed?.description || msg.content || '')
  const combined = [title, description].filter(Boolean).join('\n').trim()
  if (!combined) return null

  // Avatar oficial 3D de WoW Forever si vino en el thumbnail del embed
  let avatarUrl = ''
  for (const emb of embeds) {
    const thumb = emb?.thumbnail?.url || emb?.thumbnail?.proxy_url || ''
    if (thumb && /^https?:\/\//i.test(thumb)) {
      avatarUrl = thumb
      break
    }
  }

  // 1) PROGRESO DE PROFESIONES
  if (/profession\s+progress|progreso\s+de\s+profesi/i.test(combined)) {
    const professions = parseProfessionsFromText(description)
    if (professions.length === 0) return null

    // El nombre del personaje viene en la primera línea antes del bloque de código / profesión
    let characterName = ''
    const boldFirst = description.match(/^\s*\*\*([^*\n]{2,48})\*\*/)
    if (boldFirst) {
      characterName = cleanCharacterName(boldFirst[1])
    } else {
      const lines = combined
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter(Boolean)
      for (const l of lines) {
        if (/profession\s+progress|progreso\s+de\s+profesi/i.test(l)) continue
        if (l === '...' || l === 'Imagen') continue
        if (/^[A-Za-zÀ-ÿ ]+\s+\d+\s*(?:→|->)/.test(l)) break
        characterName = cleanCharacterName(l)
        break
      }
    }

    if (!characterName || characterName.length < 2) return null

    const summary = professions
      .map(
        (p) =>
          `${p.name} ${p.fromSkill} → ${p.skill}${p.gain > 0 ? ` (+${p.gain})` : ''} (${p.skill}/${p.maxSkill})`,
      )
      .join(' · ')

    return {
      messageId,
      type: 'profession',
      category: 'progreso',
      characterName,
      nameKey: normalizeCharacterKey(characterName),
      avatarUrl,
      level: 0,
      professions,
      summary,
      postedAt,
    }
  }

  // 2) SUBIDA DE NIVEL
  const levelRx =
    /(?:^|\n)\s*\*\*([^*\n]{2,48})\*\*(?:\s*\([^)]*\))?\s+(?:reached\s+level|alcanz[oó]\s+el\s+nivel|subi[oó]\s+al?\s+nivel)\s+\**(\d{1,2})\**/i
  const plainLevelRx =
    /(?:^|\n)\s*([A-Za-zÀ-ÿ0-9 '\-]{2,48}?)(?:\s*\([^)]*\))?\s+(?:reached\s+level|alcanz[oó]\s+el\s+nivel|subi[oó]\s+al?\s+nivel)\s+\**(\d{1,2})\**/i

  const levelMatch = description.match(levelRx) || description.match(plainLevelRx)
  if (levelMatch && (/new\s+level|wow:\s*forever|reached\s+level|alcanz[oó]\s+el\s+nivel/i.test(combined))) {
    const characterName = cleanCharacterName(levelMatch[1])
    const level = Number.parseInt(levelMatch[2], 10)
    if (!characterName || !Number.isFinite(level) || level < 1 || level > 70) return null

    return {
      messageId,
      type: 'level',
      category: 'progreso',
      characterName,
      nameKey: normalizeCharacterKey(characterName),
      avatarUrl,
      level,
      professions: [],
      summary: `¡Alcanzó el nivel ${level} en WoW: Forever!`,
      postedAt,
    }
  }

  // 3) OTROS EVENTOS DEL BOT "Dreamer's WoW Forever Tracker" (logros, mazmorras, botín, etc.)
  const authorName = String(msg.author?.username || msg.author_name || '')
  if (/wow\s*forever\s*tracker/i.test(authorName) && dataEmbed?.title && description) {
    const boldChar = description.match(/\*\*([^*\n]{2,48})\*\*/)
    if (boldChar) {
      const characterName = cleanCharacterName(boldChar[1])
      if (characterName.length >= 2) {
        const cleanTitle = title.replace(/^[^\wÀ-ÿ]+/, '').trim()
        const cleanDesc = description
          .replace(/```[a-z]*[\s\S]*?```/gi, '')
          .replace(/\*\*/g, '')
          .replace(/\(<@!?\d+>\)/g, '')
          .replace(/\s+/g, ' ')
          .trim()
        return {
          messageId,
          type: 'milestone',
          category: 'progreso',
          characterName,
          nameKey: normalizeCharacterKey(characterName),
          avatarUrl,
          level: 0,
          professions: [],
          summary: [cleanTitle, cleanDesc].filter(Boolean).join(' — ').slice(0, 260),
          postedAt,
        }
      }
    }
  }

  return null
}

/**
 * Aplica una lista de eventos parseados (ordenados de más viejo a más nuevo)
 * sobre la tabla `tracked_characters` en D1.
 */
export async function applyTrackerEventsToDb(db, rawEvents) {
  if (!Array.isArray(rawEvents) || rawEvents.length === 0) return 0

  await db
    .prepare(
      `CREATE TABLE IF NOT EXISTS tracked_characters (
        name_key TEXT PRIMARY KEY,
        display_name TEXT NOT NULL,
        level INTEGER NOT NULL DEFAULT 0,
        avatar_url TEXT NOT NULL DEFAULT '',
        professions_json TEXT NOT NULL DEFAULT '{}',
        recent_events_json TEXT NOT NULL DEFAULT '[]',
        events_count INTEGER NOT NULL DEFAULT 0,
        last_seen_at TEXT NOT NULL,
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    )
    .run()

  // Orden cronológico ascendente para que el estado final sea siempre el más reciente
  const events = [...rawEvents].sort(
    (a, b) => new Date(a.postedAt).getTime() - new Date(b.postedAt).getTime(),
  )

  // Agrupar por personaje
  const byChar = new Map()
  for (const ev of events) {
    if (!ev?.nameKey) continue
    if (!byChar.has(ev.nameKey)) byChar.set(ev.nameKey, [])
    byChar.get(ev.nameKey).push(ev)
  }

  const nowIso = new Date().toISOString()
  let updatedProfiles = 0

  for (const [nameKey, charEvents] of byChar.entries()) {
    const existing = await db
      .prepare('SELECT * FROM tracked_characters WHERE name_key = ?')
      .bind(nameKey)
      .first()

    let displayName = existing?.display_name || charEvents[charEvents.length - 1].characterName
    let level = Number(existing?.level || 0)
    let avatarUrl = existing?.avatar_url || ''
    let lastSeenAt = existing?.last_seen_at || charEvents[0].postedAt

    let profMap
    try {
      profMap = JSON.parse(existing?.professions_json || '{}') || {}
    } catch {
      profMap = {}
    }

    let recentEvents
    try {
      recentEvents = JSON.parse(existing?.recent_events_json || '[]') || []
    } catch {
      recentEvents = []
    }

    const seenEventIds = new Set(recentEvents.map((e) => e.id).filter(Boolean))

    for (const ev of charEvents) {
      if (ev.characterName) displayName = ev.characterName
      if (ev.level > level) level = ev.level
      if (ev.avatarUrl) avatarUrl = ev.avatarUrl
      if (!lastSeenAt || new Date(ev.postedAt).getTime() >= new Date(lastSeenAt).getTime()) {
        lastSeenAt = ev.postedAt
      }

      for (const p of ev.professions || []) {
        const prev = profMap[p.id]
        const prevTime = prev?.updatedAt ? new Date(prev.updatedAt).getTime() : 0
        const evTime = new Date(ev.postedAt).getTime()
        if (!prev || evTime >= prevTime || p.skill > prev.skill) {
          profMap[p.id] = {
            id: p.id,
            name: p.name,
            guideId: p.guideId || prev?.guideId || '',
            skill: Math.max(p.skill, prev?.skill || 0),
            maxSkill: Math.max(p.maxSkill, prev?.maxSkill || 0),
            lastGain: p.gain,
            updatedAt: ev.postedAt,
          }
        }
      }

      const evKey = ev.messageId || `${ev.type}:${ev.postedAt}:${ev.summary}`
      if (!seenEventIds.has(evKey)) {
        seenEventIds.add(evKey)
        recentEvents.push({
          id: evKey,
          type: ev.type,
          summary: ev.summary,
          postedAt: ev.postedAt,
        })
      }
    }

    // Quedarnos con los 12 hitos más recientes ordenados de más nuevo a más viejo
    recentEvents.sort((a, b) => new Date(b.postedAt).getTime() - new Date(a.postedAt).getTime())
    const trimmedEvents = recentEvents.slice(0, 12)
    const eventsCount = Math.max(Number(existing?.events_count || 0), seenEventIds.size)

    await db
      .prepare(
        `INSERT INTO tracked_characters
          (name_key, display_name, level, avatar_url, professions_json, recent_events_json, events_count, last_seen_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
         ON CONFLICT(name_key) DO UPDATE SET
          display_name = excluded.display_name,
          level = excluded.level,
          avatar_url = CASE WHEN excluded.avatar_url != '' THEN excluded.avatar_url ELSE tracked_characters.avatar_url END,
          professions_json = excluded.professions_json,
          recent_events_json = excluded.recent_events_json,
          events_count = excluded.events_count,
          last_seen_at = excluded.last_seen_at,
          updated_at = excluded.updated_at`,
      )
      .bind(
        nameKey,
        displayName,
        level,
        avatarUrl,
        JSON.stringify(profMap),
        JSON.stringify(trimmedEvents),
        eventsCount,
        lastSeenAt,
        nowIso,
      )
      .run()

    updatedProfiles++
  }

  return updatedProfiles
}

/**
 * Reconstruye perfiles desde los mensajes ya guardados en `discord_logs`
 * (útil la primera vez antes del próximo sync de Discord).
 */
export async function backfillTrackedCharactersFromLogs(db) {
  const { results } = await db
    .prepare(
      "SELECT id, author_name, author_avatar, content, posted_at FROM discord_logs WHERE id NOT LIKE 'seed-log-%' ORDER BY posted_at ASC LIMIT 300",
    )
    .all()

  const events = []
  for (const row of results || []) {
    const parsed = parseTrackerMessage(row)
    if (parsed) events.push(parsed)
  }
  return applyTrackerEventsToDb(db, events)
}
