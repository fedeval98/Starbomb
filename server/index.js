import {
  buildOAuthStateCookie,
  clearOAuthStateCookie,
  clearSessionCookie,
  createSession,
  destroySession,
  generateSessionToken,
  getAuthUser,
  hashPassword,
  hashToken,
  parseCookies,
  readOAuthStateCookie,
  verifyPassword,
} from './auth.js'
import { ensureDatabaseReady } from './db.js'
import { isDiscordConfigured, syncDiscordChannelReadOnly } from './discord.js'
import { backfillTrackedCharactersFromLogs, normalizeCharacterKey } from './tracker.js'
import {
  fetchBlizzardCharacterLiveDetail,
  fetchCharacterProfessionsRecipes,
  inferCharacterRole,
  isBlizzardConfigured,
  parseBulkPriceText,
  parseCopperValue,
  resolveMissingItemIcons,
  resolveRecipeCatalogEs,
  syncBlizzardAhPrices,
  syncBlizzardGuildRoster,
} from './blizzard.js'
import {
  buildGoogleAuthUrl,
  exchangeGoogleCode,
  isConfiguredAdminEmail,
  isGoogleConfigured,
} from './google.js'
import { REAGENTS } from '../src/lib/professions/recipes.js'
import { ACHIEVEMENTS_BY_ID } from '../src/lib/achievements.js'
import {
  buildCharacterPreviewAchievements,
  loadAchievementTotalsByUser,
  syncAndLoadGuildAchievements,
} from './achievements.js'

const PROFESSION_SKIN_REQUIREMENTS = {
  prof_alchemy: { profId: 'alchemy', label: 'Alquimia' },
  prof_blacksmithing: { profId: 'blacksmithing', label: 'Herrería' },
  prof_engineering: { profId: 'engineering', label: 'Ingeniería' },
  prof_enchanting: { profId: 'enchanting', label: 'Encantamiento' },
  prof_tailoring: { profId: 'tailoring', label: 'Sastrería' },
  prof_leatherworking: { profId: 'leatherworking', label: 'Peletería' },
  prof_cooking: { profId: 'cooking', label: 'Cocina' },
  prof_firstaid: { profId: 'firstaid', label: 'Primeros Auxilios' },
  prof_fishing: { profId: 'fishing', label: 'Pesca' },
  prof_herbalism: { profId: 'herbalism', label: 'Herboristería' },
  prof_mining: { profId: 'mining', label: 'Minería' },
  prof_skinning: { profId: 'skinning', label: 'Desuello' },
}
const VALID_SKINS = new Set([
  'pergamino',
  'arcano',
  'starbomb',
  'sombrio',
  'bosque',
  'polar',
  'tostada',
  ...Object.keys(PROFESSION_SKIN_REQUIREMENTS),
])

async function getUserMaxedProfessions(db, user) {
  if (!user?.id) return []
  const candidateKeys = new Set()
  const mainKey = normalizeCharacterKey(user.main_character_name || '')
  if (mainKey) candidateKeys.add(mainKey)

  const [booksRes, achRes] = await Promise.all([
    db
      .prepare('SELECT name FROM characters WHERE user_id = ?')
      .bind(user.id)
      .all()
      .catch(() => ({ results: [] })),
    db
      .prepare(
        `SELECT achievement_id FROM user_achievements
         WHERE user_id = ? AND achievement_id LIKE 'prof-300-%'`,
      )
      .bind(user.id)
      .all()
      .catch(() => ({ results: [] })),
  ])

  for (const b of booksRes.results || []) {
    const k = normalizeCharacterKey(b.name || '')
    if (k) candidateKeys.add(k)
  }

  const keyList = Array.from(candidateKeys)
  let trackedRows
  try {
    if (keyList.length > 0) {
      const ph = keyList.map(() => '?').join(',')
      const res = await db
        .prepare(
          `SELECT professions_json FROM tracked_characters
           WHERE owner_user_id = ? OR name_key IN (${ph})`,
        )
        .bind(user.id, ...keyList)
        .all()
      trackedRows = res.results || []
    } else {
      const res = await db
        .prepare('SELECT professions_json FROM tracked_characters WHERE owner_user_id = ?')
        .bind(user.id)
        .all()
      trackedRows = res.results || []
    }
  } catch {
    trackedRows = []
  }

  const maxed = new Set()
  // 1) Logros de Maestría 300 ya desbloqueados en la cuenta (persisten incluso si cambia de profesión un alter)
  for (const a of achRes.results || []) {
    const pid = String(a.achievement_id || '').replace(/^prof-300-/, '')
    if (pid) maxed.add(pid)
  }
  // 2) Nivel 300/300 en vivo en cualquiera de los personajes/alters/libros de la cuenta
  for (const row of trackedRows) {
    let profs
    try {
      profs = JSON.parse(row.professions_json || '{}') || {}
    } catch {
      continue
    }
    for (const [pid, p] of Object.entries(profs)) {
      if (Number(p?.skill || 0) >= 300) {
        maxed.add(p?.id || pid)
      }
    }
  }
  return Array.from(maxed)
}
const VALID_BOOK_FORMATS = new Set(['directo', 'diario'])
const VALID_PRIORITIES = new Set(['esencial', 'recomendado', 'opcional'])
const VALID_ROLES = new Set(['pending', 'member', 'admin'])
const ALLIANCE_RACE_CLASSES = {
  Humano: ['Guerrero', 'Paladín', 'Cazador', 'Pícaro', 'Sacerdote', 'Mago', 'Brujo'],
  Enano: ['Guerrero', 'Paladín', 'Cazador', 'Pícaro', 'Sacerdote', 'Chamán'],
  'Elfo de la Noche': ['Guerrero', 'Cazador', 'Pícaro', 'Sacerdote', 'Druida'],
  Gnomo: ['Guerrero', 'Pícaro', 'Sacerdote', 'Mago', 'Brujo'],
  'Skyborne (Cielonato)': ['Guerrero', 'Cazador', 'Pícaro', 'Druida', 'Mago'],
}
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif'])
const MAX_UPLOAD_BYTES = 5 * 1024 * 1024 // 5 MB
const AH_SYNC_INTERVAL_MS = 30 * 60 * 1000 // Refresco de Subasta EU-RP cada 30 minutos

function validateAllianceRaceClass(race, className) {
  const allowedClasses = ALLIANCE_RACE_CLASSES[race]
  if (!allowedClasses) return { valid: false, error: 'Seleccioná una raza válida de la Alianza de WoW Forever.' }
  if (!allowedClasses.includes(className)) {
    return {
      valid: false,
      error: `La raza ${race} no puede ser ${className} en WoW Forever.`,
    }
  }
  return { valid: true }
}

function canWriteBooks(user) {
  return Boolean(user && (user.role === 'member' || user.role === 'admin'))
}

function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ...extraHeaders,
    },
  })
}

function computeWeakEtag(str) {
  // FNV-1a 64-bit split en dos 32-bit hashes: instantáneo (<0.1ms) y suficiente para ETag de respuestas JSON
  let h1 = 0x811c9dc5
  let h2 = 0x01000193
  for (let i = 0; i < str.length; i++) {
    const c = str.charCodeAt(i)
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b)
  }
  return `W/"${(h1 >>> 0).toString(16)}-${(h2 >>> 0).toString(16)}-${str.length}"`
}

function jsonCached(request, data, { maxAge = 60, swr = 300, isPrivate = false } = {}) {
  const payload = JSON.stringify(data)
  const etag = computeWeakEtag(payload)
  const cacheControl = `${isPrivate ? 'private' : 'public'}, max-age=${maxAge}, stale-while-revalidate=${swr}`

  const ifNoneMatch = request.headers.get('If-None-Match')
  if (ifNoneMatch && ifNoneMatch.trim() === etag) {
    return new Response(null, {
      status: 304,
      headers: {
        ETag: etag,
        'Cache-Control': cacheControl,
      },
    })
  }

  return new Response(payload, {
    status: 200,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      ETag: etag,
      'Cache-Control': cacheControl,
    },
  })
}

async function readJson(request) {
  try {
    return await request.json()
  } catch {
    return null
  }
}

function getMaxCharacters(env) {
  const parsed = Number.parseInt(env.MAX_CHARACTERS_PER_ACCOUNT || '10', 10)
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 10
}

function sanitizeUrl(url) {
  if (!url || typeof url !== 'string') return ''
  const trimmed = url.trim()
  if (trimmed.startsWith('/')) return trimmed
  try {
    const parsed = new URL(trimmed)
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') return trimmed
  } catch {
    return ''
  }
  return ''
}

function isValidCurseForgeUrl(url) {
  if (!url || typeof url !== 'string') return false
  try {
    const parsed = new URL(url.trim())
    return parsed.protocol === 'https:' || parsed.protocol === 'http:'
  } catch {
    return false
  }
}

async function fetchCurseForgeIcon(curseforgeUrl) {
  try {
    const parsed = new URL(curseforgeUrl.trim())
    const match = parsed.pathname.match(/^\/wow\/addons\/([^/?#]+)/i)
    if (!match) return ''
    const slug = match[1].toLowerCase()
    const res = await fetch(`https://api.cfwidget.com/wow/addons/${encodeURIComponent(slug)}`, {
      headers: { 'User-Agent': 'StarbombGuild/1.0' },
      signal: AbortSignal.timeout(3500),
    })
    if (!res.ok) return ''
    const data = await res.json().catch(() => null)
    return sanitizeUrl(data?.thumbnail || '')
  } catch {
    return ''
  }
}

const BLIZZARD_RENDER_PREFIX = 'https://render.worldofwarcraft.com/forever-eu/'
const SAFE_WOW_IMG_PATH_RE = /^(?:character|icons)\/[a-z0-9/._-]+\.(?:jpg|jpeg|png|webp)$/i

function proxyBlizzardImageUrl(url) {
  const s = String(url || '').trim()
  if (!s.startsWith(BLIZZARD_RENDER_PREFIX)) return s
  const rel = s.slice(BLIZZARD_RENDER_PREFIX.length)
  if (!rel || rel.includes('..') || !SAFE_WOW_IMG_PATH_RE.test(rel)) return s
  return `/api/wow-img/${rel}`
}

const EQUIP_QUALITY_ORDER = {
  LEGENDARY: 5,
  EPIC: 4,
  RARE: 3,
  UNCOMMON: 2,
  COMMON: 1,
  POOR: 0,
}

function summarizeEquipment(equipObj, iconMap = null) {
  const items = Object.entries(equipObj || {})
    .map(([slot, it]) => ({ slot, ...it }))
    .filter((it) => it && it.id && it.name)
  const counts = { legendary: 0, epic: 0, rare: 0, uncommon: 0, common: 0 }
  for (const it of items) {
    const q = String(it.quality || 'COMMON').toUpperCase()
    if (q === 'LEGENDARY') counts.legendary += 1
    else if (q === 'EPIC') counts.epic += 1
    else if (q === 'RARE') counts.rare += 1
    else if (q === 'UNCOMMON') counts.uncommon += 1
    else counts.common += 1
  }
  const notable = [...items]
    .sort((a, b) => (EQUIP_QUALITY_ORDER[b.quality] ?? 1) - (EQUIP_QUALITY_ORDER[a.quality] ?? 1))
    .slice(0, 3)
    .map((it) => ({
      id: it.id,
      name: it.name,
      quality: it.quality || 'COMMON',
      slotName: it.slotName || it.slot,
      icon: proxyBlizzardImageUrl(iconMap?.get(Number(it.id)) || it.icon || ''),
    }))
  return {
    total: items.length,
    ...counts,
    notable,
  }
}

function compactEquipmentForCards(equipObj, iconMap = null) {
  const out = {}
  for (const [slot, it] of Object.entries(equipObj || {})) {
    if (!it || !it.id || !it.name) continue
    out[slot] = {
      id: it.id,
      name: it.name,
      quality: it.quality || 'COMMON',
      slotName: it.slotName || slot,
      icon: proxyBlizzardImageUrl(iconMap?.get(Number(it.id)) || it.icon || ''),
    }
  }
  return out
}

function attachEquipmentIcons(equipObj, iconMap) {
  const out = {}
  for (const [slot, it] of Object.entries(equipObj || {})) {
    if (!it || !it.id) continue
    out[slot] = {
      ...it,
      icon: proxyBlizzardImageUrl(iconMap?.get(Number(it.id)) || it.icon || ''),
    }
  }
  return out
}

async function loadItemIconsMap(db) {
  const map = new Map()
  try {
    const { results } = await db.prepare('SELECT item_id, icon_url FROM item_icons').all()
    for (const row of results || []) {
      if (row.icon_url) map.set(Number(row.item_id), proxyBlizzardImageUrl(row.icon_url))
    }
  } catch {
    // Tabla aún no creada
  }
  return map
}

function parseTrackedProfileRow(row, iconMap = null) {
  let profObj
  let recentEvents
  let equipObj
  let statsObj
  let talentsObj
  try {
    profObj = JSON.parse(row.professions_json || '{}') || {}
  } catch {
    profObj = {}
  }
  try {
    recentEvents = JSON.parse(row.recent_events_json || '[]') || []
  } catch {
    recentEvents = []
  }
  try {
    equipObj = JSON.parse(row.equipment_json || '{}') || {}
  } catch {
    equipObj = {}
  }
  try {
    statsObj = JSON.parse(row.stats_json || '{}') || {}
  } catch {
    statsObj = {}
  }
  try {
    talentsObj = JSON.parse(row.talents_json || '{}') || {}
  } catch {
    talentsObj = {}
  }
  const hasStats = statsObj && Number(statsObj.health || 0) > 0
  const hasTalents = Array.isArray(talentsObj?.groups) && talentsObj.groups.length > 0
  const inferredRole =
    row.role ||
    talentsObj?.role ||
    inferCharacterRole(row.class_name || '', talentsObj?.groups?.[0]?.trees || [])
  const professions = Object.values(profObj)
    .map((p) => {
      const { recipes, ...rest } = p || {}
      return {
        ...rest,
        recipeCount: Array.isArray(recipes) ? recipes.length : Number(rest.recipeCount || 0),
      }
    })
    .sort((a, b) => (b.skill || 0) - (a.skill || 0))
  return {
    name_key: row.name_key,
    display_name: row.display_name,
    level: Number(row.level || 0),
    avatar_url: proxyBlizzardImageUrl(row.avatar_url || ''),
    race: row.race || '',
    class_name: row.class_name || '',
    role: inferredRole,
    spec_name: talentsObj?.primarySpec || '',
    points_split: talentsObj?.pointsSplit || '',
    guild_rank: Number.isFinite(Number(row.guild_rank)) ? Number(row.guild_rank) : 99,
    blizzard_slug: row.blizzard_slug || '',
    owner_user_id: row.owner_user_id || '',
    professions,
    equipment: iconMap ? attachEquipmentIcons(equipObj, iconMap) : equipObj,
    equipment_compact: compactEquipmentForCards(equipObj, iconMap),
    equipment_summary: summarizeEquipment(equipObj, iconMap),
    stats: hasStats ? statsObj : null,
    talents: hasTalents ? talentsObj : null,
    recent_events: recentEvents,
    events_count: Number(row.events_count || 0),
    last_seen_at: row.last_seen_at,
  }
}

async function loadTrackedMap(db) {
  const map = new Map()
  try {
    const { results } = await db.prepare('SELECT * FROM tracked_characters').all()
    for (const row of results || []) {
      map.set(row.name_key, parseTrackedProfileRow(row))
    }
  } catch {
    // Tabla aún no creada
  }
  return map
}

async function handleApi(request, env, ctx) {
  await ensureDatabaseReady(env.DB)

  const url = new URL(request.url)
  const path = url.pathname
  const method = request.method.toUpperCase()
  const maxCharacters = getMaxCharacters(env)

  // ---------- HEALTH ----------
  if (path === '/api/health' && method === 'GET') {
    return json({
      ok: true,
      guild: 'Starbomb Guild',
      maxCharacters,
      discordConfigured: isDiscordConfigured(env),
      googleConfigured: isGoogleConfigured(env),
      blizzardConfigured: isBlizzardConfigured(env),
      blizzardRuleset: `${(env.BLIZZARD_REGION || 'eu').toUpperCase()}-${(env.BLIZZARD_RULESET || 'rp').toUpperCase()}`,
      channelName: env.DISCORD_CHANNEL_NAME || '#cronicas-rol',
    })
  }

  // ---------- PROXY CACHEADO HTTP/3 PARA IMÁGENES DE BLIZZARD RENDER (AVATARES E ÍCONOS) ----------
  if (path.startsWith('/api/wow-img/') && method === 'GET') {
    const rel = path.slice('/api/wow-img/'.length)
    if (!rel || rel.includes('..') || !SAFE_WOW_IMG_PATH_RE.test(rel)) {
      return json({ error: 'Ruta de imagen inválida' }, 400)
    }
    const cache = typeof caches !== 'undefined' ? caches.default : null
    const cacheKey = new Request(url.toString(), { method: 'GET' })
    if (cache) {
      const cached = await cache.match(cacheKey)
      if (cached) return cached
    }
    const upstream = await fetch(`${BLIZZARD_RENDER_PREFIX}${rel}`, {
      headers: { 'User-Agent': 'StarbombGuild/1.0' },
      signal: AbortSignal.timeout(8000),
    })
    if (!upstream.ok) {
      return new Response(null, { status: upstream.status })
    }
    const isIcon = rel.startsWith('icons/')
    const headers = new Headers()
    headers.set('Content-Type', upstream.headers.get('Content-Type') || 'image/jpeg')
    headers.set(
      'Cache-Control',
      isIcon
        ? 'public, max-age=31536000, immutable'
        : 'public, max-age=604800, stale-while-revalidate=86400',
    )
    headers.set('X-Content-Type-Options', 'nosniff')
    const response = new Response(upstream.body, { status: 200, headers })
    if (cache) ctx.waitUntil(cache.put(cacheKey, response.clone()).catch(() => {}))
    return response
  }

  // ---------- MEDIA (Cloudflare R2) ----------
  if (path.startsWith('/api/media/') && method === 'GET') {
    const key = decodeURIComponent(path.slice('/api/media/'.length))
    if (!key || key.includes('..')) return json({ error: 'Ruta de imagen inválida' }, 400)
    const object = await env.MEDIA.get(key)
    if (!object) return json({ error: 'Imagen no encontrada' }, 404)
    const headers = new Headers()
    object.writeHttpMetadata(headers)
    headers.set('etag', object.httpEtag)
    headers.set('Cache-Control', 'public, max-age=31536000, immutable')
    return new Response(object.body, { headers })
  }

  if (path === '/api/media/upload' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para subir imágenes.' }, 401)

    const formData = await request.formData().catch(() => null)
    if (!formData) return json({ error: 'Formulario inválido.' }, 400)

    const file = formData.get('file')
    const scope = String(formData.get('scope') || 'book')

    if (!canWriteBooks(user)) {
      return json(
        { error: 'Solo los miembros habilitados de Starbomb pueden subir imágenes.' },
        403,
      )
    }
    if (!file || typeof file === 'string') {
      return json({ error: 'Seleccioná una imagen para subir.' }, 400)
    }
    if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
      return json({ error: 'Formato no permitido. Usá JPG, PNG, WebP o GIF.' }, 400)
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      return json({ error: 'La imagen supera el límite de 5 MB.' }, 400)
    }

    const ext = file.type.split('/')[1]?.replace('jpeg', 'jpg') || 'bin'
    const safeScope = ['book', 'gallery', 'avatar'].includes(scope) ? scope : 'book'
    const key = `${safeScope}/${user.id}/${crypto.randomUUID()}.${ext}`

    await env.MEDIA.put(key, file.stream(), {
      httpMetadata: { contentType: file.type },
      customMetadata: { uploadedBy: user.id, scope: safeScope },
    })

    return json({ url: `/api/media/${key}`, key }, 201)
  }

  // ---------- AUTH (Google OAuth + Perfil de Personaje + Respaldo Oficial) ----------
  if (path === '/api/auth/me' && method === 'GET') {
    const user = await getAuthUser(request, env.DB)
    const googleConfigured = isGoogleConfigured(env)
    if (!user) return json({ user: null, maxCharacters, googleConfigured })
    const [countRow, maxedProfessions] = await Promise.all([
      env.DB.prepare('SELECT COUNT(*) as total FROM characters WHERE user_id = ?')
        .bind(user.id)
        .first(),
      getUserMaxedProfessions(env.DB, user),
    ])
    return json({
      user: { ...user, maxed_professions: maxedProfessions },
      characterCount: Number(countRow?.total || 0),
      maxCharacters,
      googleConfigured,
    })
  }

  if (path === '/api/auth/google' && method === 'GET') {
    if (!isGoogleConfigured(env)) {
      return Response.redirect(new URL('/acceso?error=google_not_configured', url.origin), 302)
    }
    const state = generateSessionToken()
    const authUrl = buildGoogleAuthUrl(request, env, state)
    return new Response(null, {
      status: 302,
      headers: {
        Location: authUrl,
        'Set-Cookie': buildOAuthStateCookie(state, request),
      },
    })
  }

  if (path === '/api/auth/google/callback' && method === 'GET') {
    const errorParam = url.searchParams.get('error')
    const code = url.searchParams.get('code') || ''
    const state = url.searchParams.get('state') || ''
    const expectedState = readOAuthStateCookie(request)

    if (errorParam || !code || !state || !expectedState || state !== expectedState) {
      const headers = new Headers({
        Location: `${url.origin}/acceso?error=google_cancelled`,
      })
      headers.append('Set-Cookie', clearOAuthStateCookie(request))
      return new Response(null, { status: 302, headers })
    }

    try {
      const profile = await exchangeGoogleCode(request, env, code)

      let user = await env.DB.prepare(
        'SELECT id, username, main_character_name, avatar_url, role FROM users WHERE google_sub = ? OR lower(email) = ?',
      )
        .bind(profile.sub, profile.email)
        .first()

      const shouldBeAdmin = isConfiguredAdminEmail(profile.email, env)

      if (!user) {
        const userId = `usr-${crypto.randomUUID()}`
        const uniqueUsername = `miembro-${userId.slice(-6)}`
        const randomHash = await hashPassword(generateSessionToken())
        const initialRole = shouldBeAdmin ? 'admin' : 'pending'

        await env.DB.prepare(
          `INSERT INTO users (id, username, email, password_hash, role, google_sub, main_character_name, avatar_url)
           VALUES (?, ?, ?, ?, ?, ?, '', '')`,
        )
          .bind(userId, uniqueUsername, profile.email, randomHash, initialRole, profile.sub)
          .run()

        user = {
          id: userId,
          username: uniqueUsername,
          main_character_name: '',
          avatar_url: '',
          role: initialRole,
        }
      } else {
        const nextRole = shouldBeAdmin ? 'admin' : user.role
        await env.DB.prepare(`UPDATE users SET google_sub = ?, role = ? WHERE id = ?`)
          .bind(profile.sub, nextRole, user.id)
          .run()
        user = { ...user, role: nextRole }
      }

      const sessionCookie = await createSession(env.DB, user.id, request)
      const headers = new Headers({ Location: `${url.origin}/mi-cuenta` })
      headers.append('Set-Cookie', sessionCookie)
      headers.append('Set-Cookie', clearOAuthStateCookie(request))
      return new Response(null, { status: 302, headers })
    } catch (err) {
      console.error(JSON.stringify({ event: 'google_oauth_error', error: String(err) }))
      const headers = new Headers({
        Location: `${url.origin}/acceso?error=google_failed`,
      })
      headers.append('Set-Cookie', clearOAuthStateCookie(request))
      return new Response(null, { status: 302, headers })
    }
  }

  if (path === '/api/auth/profile' && method === 'PATCH') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión primero.' }, 401)
    const body = await readJson(request)
    const charName = String(body?.main_character_name || '').trim()
    if (charName.length < 2 || charName.length > 40) {
      return json(
        { error: 'Ingresá el nombre de tu personaje (entre 2 y 40 caracteres).' },
        400,
      )
    }
    await env.DB.prepare('UPDATE users SET main_character_name = ? WHERE id = ?')
      .bind(charName, user.id)
      .run()

    return json({
      user: { ...user, main_character_name: charName },
    })
  }

  if (path === '/api/auth/login' && method === 'POST') {
    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const identifier = String(body.identifier || body.email || '')
      .trim()
      .toLowerCase()
    const password = String(body.password || '')

    if (!identifier || !password) {
      return json({ error: 'Completá usuario y contraseña.' }, 400)
    }

    const user = await env.DB.prepare(
      'SELECT id, username, main_character_name, avatar_url, password_hash, role FROM users WHERE lower(email) = ? OR lower(username) = ?',
    )
      .bind(identifier, identifier)
      .first()

    if (!user || !(await verifyPassword(password, user.password_hash))) {
      return json({ error: 'Credenciales incorrectas.' }, 401)
    }

    const cookie = await createSession(env.DB, user.id, request)
    const countRow = await env.DB.prepare('SELECT COUNT(*) as total FROM characters WHERE user_id = ?')
      .bind(user.id)
      .first()

    return json(
      {
        user: {
          id: user.id,
          username: user.username,
          main_character_name: user.main_character_name || '',
          avatar_url: user.avatar_url || '',
          role: user.role,
        },
        characterCount: Number(countRow?.total || 0),
        maxCharacters,
      },
      200,
      { 'Set-Cookie': cookie },
    )
  }

  if (path === '/api/auth/logout' && method === 'POST') {
    await destroySession(request, env.DB)
    return json({ ok: true }, 200, { 'Set-Cookie': clearSessionCookie(request) })
  }

  // ---------- BOOKS & CHARACTERS ----------
  if (path === '/api/books' && method === 'GET') {
    const user = await getAuthUser(request, env.DB)
    const mine = url.searchParams.get('mine') === '1'
    const q = (url.searchParams.get('q') || '').trim().toLowerCase()
    const skin = (url.searchParams.get('skin') || '').trim().toLowerCase()
    const className = (url.searchParams.get('class') || '').trim().toLowerCase()

    if (mine && !user) return json({ error: 'Iniciá sesión para ver tus personajes.' }, 401)

    const { results } = await env.DB.prepare(
      `SELECT c.*,
         COALESCE(NULLIF(u.main_character_name, ''), c.name) as owner_username,
         (SELECT COUNT(*) FROM book_chapters ch WHERE ch.character_id = c.id AND (ch.published = 1 OR c.user_id = ?)) as chapter_count
       FROM characters c
       LEFT JOIN users u ON u.id = c.user_id
       ORDER BY c.updated_at DESC`,
    )
      .bind(user?.id || '')
      .all()

    const trackedMap = await loadTrackedMap(env.DB)
    let filtered = (results || []).map((c) => ({
      ...c,
      tracker: trackedMap.get(normalizeCharacterKey(c.name)) || null,
    }))
    if (mine && user) {
      filtered = filtered.filter((c) => c.user_id === user.id)
    }
    if (skin && VALID_SKINS.has(skin)) {
      filtered = filtered.filter((c) => c.book_skin === skin)
    }
    if (className) {
      filtered = filtered.filter((c) => c.class_name.toLowerCase() === className)
    }
    if (q) {
      filtered = filtered.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.book_title.toLowerCase().includes(q) ||
          c.owner_username.toLowerCase().includes(q) ||
          c.summary.toLowerCase().includes(q),
      )
    }

    if (mine) {
      return json({ books: filtered, maxCharacters }, 200, { 'Cache-Control': 'no-store' })
    }
    return jsonCached(request, { books: filtered, maxCharacters }, {
      maxAge: 60,
      swr: 300,
      isPrivate: true,
    })
  }

const BOOK_REACTION_EMOTES = ['👍', '❤️', '🔥', '😂', '😮', '😢', '⚔️', '👎']
const BOOK_REACTION_EMOTE_SET = new Set(BOOK_REACTION_EMOTES)

async function loadBookReactions(db, charId, currentUserId = '') {
  try {
    const { results } = await db
      .prepare(
        `SELECT r.emote, r.user_id,
                COALESCE(NULLIF(u.main_character_name, ''), NULLIF(u.username, ''), 'Miembro') AS display_name
         FROM book_reactions r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.character_id = ?
         ORDER BY r.created_at ASC`,
      )
      .bind(charId)
      .all()

    const grouped = new Map()
    for (const row of results || []) {
      if (!BOOK_REACTION_EMOTE_SET.has(row.emote)) continue
      if (!grouped.has(row.emote)) {
        grouped.set(row.emote, {
          emote: row.emote,
          count: 0,
          reactedByMe: false,
          users: [],
        })
      }
      const entry = grouped.get(row.emote)
      entry.count += 1
      if (currentUserId && row.user_id === currentUserId) {
        entry.reactedByMe = true
      }
      if (row.display_name && entry.users.length < 12) {
        entry.users.push(row.display_name)
      }
    }

    return BOOK_REACTION_EMOTES.map((e) => grouped.get(e)).filter(Boolean)
  } catch {
    return []
  }
}

function groupReactionRows(rows, currentUserId = '') {
  const grouped = new Map()
  for (const row of rows || []) {
    if (!BOOK_REACTION_EMOTE_SET.has(row.emote)) continue
    if (!grouped.has(row.emote)) {
      grouped.set(row.emote, {
        emote: row.emote,
        count: 0,
        reactedByMe: false,
        users: [],
      })
    }
    const entry = grouped.get(row.emote)
    entry.count += 1
    if (currentUserId && row.user_id === currentUserId) {
      entry.reactedByMe = true
    }
    if (row.display_name && entry.users.length < 12) {
      entry.users.push(row.display_name)
    }
  }
  return BOOK_REACTION_EMOTES.map((e) => grouped.get(e)).filter(Boolean)
}

async function loadChapterReactionsByBook(db, charId, currentUserId = '') {
  try {
    const { results } = await db
      .prepare(
        `SELECT r.chapter_id, r.emote, r.user_id,
                COALESCE(NULLIF(u.main_character_name, ''), NULLIF(u.username, ''), 'Miembro') AS display_name
         FROM chapter_reactions r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.character_id = ?
         ORDER BY r.created_at ASC`,
      )
      .bind(charId)
      .all()

    const byChapter = new Map()
    for (const row of results || []) {
      if (!byChapter.has(row.chapter_id)) byChapter.set(row.chapter_id, [])
      byChapter.get(row.chapter_id).push(row)
    }

    const out = {}
    for (const [chapId, rows] of byChapter.entries()) {
      out[chapId] = groupReactionRows(rows, currentUserId)
    }
    return out
  } catch {
    return {}
  }
}

async function loadChapterReactions(db, chapterId, currentUserId = '') {
  try {
    const { results } = await db
      .prepare(
        `SELECT r.emote, r.user_id,
                COALESCE(NULLIF(u.main_character_name, ''), NULLIF(u.username, ''), 'Miembro') AS display_name
         FROM chapter_reactions r
         LEFT JOIN users u ON u.id = r.user_id
         WHERE r.chapter_id = ?
         ORDER BY r.created_at ASC`,
      )
      .bind(chapterId)
      .all()
    return groupReactionRows(results || [], currentUserId)
  } catch {
    return []
  }
}

  const bookDetailMatch = path.match(/^\/api\/books\/([^/]+)$/)
  if (bookDetailMatch && method === 'GET') {
    const charId = decodeURIComponent(bookDetailMatch[1])
    const user = await getAuthUser(request, env.DB)

    const character = await env.DB.prepare(
      `SELECT c.*, COALESCE(NULLIF(u.main_character_name, ''), c.name) as owner_username
       FROM characters c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.id = ?`,
    )
      .bind(charId)
      .first()

    if (!character) return json({ error: 'Libro no encontrado.' }, 404)

    const canEdit = Boolean(
      canWriteBooks(user) && (user.id === character.user_id || user.role === 'admin'),
    )
    const chapterQuery = canEdit
      ? 'SELECT * FROM book_chapters WHERE character_id = ? ORDER BY chapter_order ASC, created_at ASC'
      : 'SELECT * FROM book_chapters WHERE character_id = ? AND published = 1 ORDER BY chapter_order ASC, created_at ASC'

    const { results: chapters } = await env.DB.prepare(chapterQuery).bind(charId).all()
    const trackedMap = await loadTrackedMap(env.DB)
    const enrichedChar = {
      ...character,
      tracker: trackedMap.get(normalizeCharacterKey(character.name)) || null,
    }
    const ownerRow =
      character.user_id
        ? await env.DB.prepare('SELECT id, main_character_name FROM users WHERE id = ?')
            .bind(character.user_id)
            .first()
            .catch(() => null)
        : null
    const [ownerMaxedProfessions, reactions, chapterReactions] = await Promise.all([
      ownerRow ? getUserMaxedProfessions(env.DB, ownerRow) : Promise.resolve([]),
      loadBookReactions(env.DB, charId, user?.id || ''),
      loadChapterReactionsByBook(env.DB, charId, user?.id || ''),
    ])
    return jsonCached(
      request,
      {
        character: enrichedChar,
        chapters: chapters || [],
        canEdit,
        ownerMaxedProfessions,
        reactions,
        chapterReactions,
      },
      { maxAge: 60, swr: 300, isPrivate: true },
    )
  }

  const bookReactionMatch = path.match(/^\/api\/books\/([^/]+)\/reactions$/)
  if (bookReactionMatch && method === 'POST') {
    const charId = decodeURIComponent(bookReactionMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para reaccionar a este libro.' }, 401)

    const body = await readJson(request)
    const emote = String(body?.emote || '').trim()
    if (!BOOK_REACTION_EMOTE_SET.has(emote)) {
      return json({ error: 'Emote de reacción no válido.' }, 400)
    }

    const exists = await env.DB.prepare('SELECT id FROM characters WHERE id = ?')
      .bind(charId)
      .first()
    if (!exists) return json({ error: 'Libro no encontrado.' }, 404)

    const existing = await env.DB.prepare(
      'SELECT 1 FROM book_reactions WHERE character_id = ? AND user_id = ? AND emote = ?',
    )
      .bind(charId, user.id, emote)
      .first()

    if (existing) {
      await env.DB.prepare(
        'DELETE FROM book_reactions WHERE character_id = ? AND user_id = ? AND emote = ?',
      )
        .bind(charId, user.id, emote)
        .run()
    } else {
      await env.DB.prepare(
        'INSERT INTO book_reactions (character_id, user_id, emote, created_at) VALUES (?, ?, ?, ?)',
      )
        .bind(charId, user.id, emote, new Date().toISOString())
        .run()
    }

    const reactions = await loadBookReactions(env.DB, charId, user.id)
    return json({ ok: true, reactions })
  }

  const chapterReactionMatch = path.match(/^\/api\/chapters\/([^/]+)\/reactions$/)
  if (chapterReactionMatch && method === 'POST') {
    const chapterId = decodeURIComponent(chapterReactionMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para reaccionar a este capítulo.' }, 401)

    const body = await readJson(request)
    const emote = String(body?.emote || '').trim()
    if (!BOOK_REACTION_EMOTE_SET.has(emote)) {
      return json({ error: 'Emote de reacción no válido.' }, 400)
    }

    const chapter = await env.DB.prepare(
      'SELECT id, character_id FROM book_chapters WHERE id = ?',
    )
      .bind(chapterId)
      .first()
    if (!chapter) return json({ error: 'Capítulo no encontrado.' }, 404)

    const existing = await env.DB.prepare(
      'SELECT 1 FROM chapter_reactions WHERE chapter_id = ? AND user_id = ? AND emote = ?',
    )
      .bind(chapterId, user.id, emote)
      .first()

    if (existing) {
      await env.DB.prepare(
        'DELETE FROM chapter_reactions WHERE chapter_id = ? AND user_id = ? AND emote = ?',
      )
        .bind(chapterId, user.id, emote)
        .run()
    } else {
      await env.DB.prepare(
        'INSERT INTO chapter_reactions (chapter_id, character_id, user_id, emote, created_at) VALUES (?, ?, ?, ?, ?)',
      )
        .bind(chapterId, chapter.character_id, user.id, emote, new Date().toISOString())
        .run()
    }

    const reactions = await loadChapterReactions(env.DB, chapterId, user.id)
    return json({ ok: true, chapterId, reactions })
  }

  // ---------- DIRECTORIO LIGERO PARA @MENCIONES EN LIBROS Y GRIMORIOS ----------
  if (path === '/api/mentions' && method === 'GET') {
    const [booksRes, trackedRes] = await Promise.all([
      env.DB.prepare(
        `SELECT id, name, title, race, class_name, avatar_url, book_title
         FROM characters
         ORDER BY updated_at DESC`,
      ).all(),
      env.DB.prepare(
        `SELECT name_key, display_name, level, race, class_name, role, avatar_url
         FROM tracked_characters
         ORDER BY level DESC, display_name ASC`,
      )
        .all()
        .catch(() => ({ results: [] })),
    ])

    const byKey = new Map()

    for (const b of booksRes.results || []) {
      const key = normalizeCharacterKey(b.name)
      if (!key) continue
      byKey.set(key, {
        name: b.name,
        name_key: key,
        book_id: b.id,
        book_title: b.book_title || '',
        title: b.title || '',
        race: b.race || '',
        class_name: b.class_name || '',
        role: '',
        level: 0,
        avatar_url: proxyBlizzardImageUrl(b.avatar_url || ''),
        to: `/libro/${encodeURIComponent(b.id)}`,
      })
    }

    for (const t of trackedRes.results || []) {
      const key = t.name_key || normalizeCharacterKey(t.display_name)
      if (!key) continue
      const existing = byKey.get(key)
      if (existing) {
        existing.level = Math.max(existing.level || 0, Number(t.level || 0))
        existing.role = t.role || existing.role
        if (!existing.race && t.race) existing.race = t.race
        if (!existing.class_name && t.class_name) existing.class_name = t.class_name
        if (t.avatar_url) existing.avatar_url = proxyBlizzardImageUrl(t.avatar_url)
      } else {
        byKey.set(key, {
          name: t.display_name,
          name_key: key,
          book_id: '',
          book_title: '',
          title: '',
          race: t.race || '',
          class_name: t.class_name || '',
          role: t.role || '',
          level: Number(t.level || 0),
          avatar_url: proxyBlizzardImageUrl(t.avatar_url || ''),
          to: `/personaje/${encodeURIComponent(key)}`,
        })
      }
    }

    const directory = [...byKey.values()].sort(
      (a, b) =>
        Number(Boolean(b.book_id)) - Number(Boolean(a.book_id)) ||
        Number(b.level || 0) - Number(a.level || 0) ||
        a.name.localeCompare(b.name, 'es'),
    )

    return jsonCached(request, { directory }, { maxAge: 180, swr: 600 })
  }

  if (path === '/api/characters' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para crear un personaje.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        {
          error:
            'Tu cuenta aún no está habilitada como Miembro. Pedile a un oficial de Starbomb que te habilite en la base.',
        },
        403,
      )
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    let targetUserId = user.id
    if (user.role === 'admin' && typeof body.user_id === 'string' && body.user_id.trim()) {
      const requestedOwnerId = body.user_id.trim()
      const targetUser = await env.DB.prepare('SELECT id FROM users WHERE id = ?')
        .bind(requestedOwnerId)
        .first()
      if (!targetUser) {
        return json({ error: 'La cuenta asignada no existe en Starbomb.' }, 404)
      }
      targetUserId = targetUser.id
    }

    const countRow = await env.DB.prepare('SELECT COUNT(*) as total FROM characters WHERE user_id = ?')
      .bind(targetUserId)
      .first()
    const currentCount = Number(countRow?.total || 0)
    if (currentCount >= maxCharacters) {
      return json(
        {
          error:
            targetUserId === user.id
              ? `Alcanzaste el límite máximo de ${maxCharacters} personajes por cuenta (igual que en el reino).`
              : `La cuenta asignada ya alcanzó el límite máximo de ${maxCharacters} libros.`,
        },
        409,
      )
    }

    const name = String(body.name || '').trim()
    const bookTitle = String(body.book_title || '').trim() || `Crónicas de ${name}`
    const skin = VALID_SKINS.has(body.book_skin) ? body.book_skin : 'pergamino'
    const skinReq = PROFESSION_SKIN_REQUIREMENTS[skin]
    if (skinReq) {
      const targetUserRow =
        targetUserId === user.id
          ? user
          : await env.DB.prepare('SELECT id, main_character_name FROM users WHERE id = ?')
              .bind(targetUserId)
              .first()
      const maxed = await getUserMaxedProfessions(env.DB, targetUserRow || user)
      if (!maxed.includes(skinReq.profId)) {
        return json(
          { error: `Necesitás el logro de ${skinReq.label} al 300/300 para desbloquear esta skin.` },
          403,
        )
      }
    }
    const bookFormat = VALID_BOOK_FORMATS.has(body.book_format) ? body.book_format : 'directo'
    const race = String(body.race || 'Humano').trim()
    const className = String(body.class_name || ALLIANCE_RACE_CLASSES[race]?.[0] || 'Guerrero').trim()

    if (name.length < 2 || name.length > 40) {
      return json({ error: 'El nombre del personaje debe tener entre 2 y 40 caracteres.' }, 400)
    }

    const comboCheck = validateAllianceRaceClass(race, className)
    if (!comboCheck.valid) {
      return json({ error: comboCheck.error }, 400)
    }

    const nameKey = normalizeCharacterKey(name)
    const trackedRow = nameKey
      ? await env.DB.prepare(
          'SELECT name_key, avatar_url, owner_user_id FROM tracked_characters WHERE name_key = ?',
        )
          .bind(nameKey)
          .first()
          .catch(() => null)
      : null

    const resolvedAvatar = sanitizeUrl(body.avatar_url) || sanitizeUrl(trackedRow?.avatar_url)

    const id = `char-${crypto.randomUUID()}`
    const nowIso = new Date().toISOString()

    await env.DB.prepare(
      `INSERT INTO characters
       (id, user_id, name, title, race, class_name, faction, avatar_url, book_title, book_subtitle, book_skin, book_format, summary, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'Alianza', ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        targetUserId,
        name,
        String(body.title || '').trim().slice(0, 80),
        race,
        className,
        resolvedAvatar,
        bookTitle.slice(0, 90),
        String(body.book_subtitle || '').trim().slice(0, 160),
        skin,
        bookFormat,
        String(body.summary || '').trim().slice(0, 400),
        nowIso,
        nowIso,
      )
      .run()

    // Si un Oficial crea y asigna un libro a un personaje del roster que todavía no tenía dueño, lo vincula automáticamente
    if (user.role === 'admin' && trackedRow && !trackedRow.owner_user_id && targetUserId) {
      await env.DB.prepare('UPDATE tracked_characters SET owner_user_id = ? WHERE name_key = ?')
        .bind(targetUserId, trackedRow.name_key)
        .run()
        .catch(() => {})
    }

    // Crea un primer capítulo de bienvenida listo para editar
    await env.DB.prepare(
      `INSERT INTO book_chapters (id, character_id, chapter_order, title, content, published)
       VALUES (?, ?, 1, ?, ?, 1)`,
    )
      .bind(
        `chap-${crypto.randomUUID()}`,
        id,
        'Capítulo I — Prólogo',
        `Aquí comienza la historia de ${name} en la hermandad Starbomb. Editá este capítulo o sumá nuevos capítulos con tus capturas de rol.`,
      )
      .run()

    const created = await env.DB.prepare(
      `SELECT c.*, COALESCE(NULLIF(u.main_character_name, ''), c.name) as owner_username
       FROM characters c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.id = ?`,
    )
      .bind(id)
      .first()
    return json(
      {
        character: created,
        characterCount: currentCount + 1,
        maxCharacters,
        assignedToSelf: targetUserId === user.id,
      },
      201,
    )
  }

  const charMatch = path.match(/^\/api\/characters\/([^/]+)$/)
  if (charMatch && method === 'PATCH') {
    const charId = decodeURIComponent(charMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const existing = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(charId).first()
    if (!existing) return json({ error: 'Personaje no encontrado.' }, 404)
    if (!canWriteBooks(user) || (existing.user_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'No tenés permiso para editar este libro.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    let nextUserId = existing.user_id
    if (user.role === 'admin' && body.user_id !== undefined) {
      const requestedOwnerId = String(body.user_id || '').trim()
      if (requestedOwnerId && requestedOwnerId !== existing.user_id) {
        const targetUser = await env.DB.prepare('SELECT id FROM users WHERE id = ?')
          .bind(requestedOwnerId)
          .first()
        if (!targetUser) {
          return json({ error: 'La cuenta destino no existe en Starbomb.' }, 404)
        }
        const targetCountRow = await env.DB.prepare(
          'SELECT COUNT(*) as total FROM characters WHERE user_id = ?',
        )
          .bind(requestedOwnerId)
          .first()
        if (Number(targetCountRow?.total || 0) >= maxCharacters) {
          return json(
            {
              error: `La cuenta destino ya alcanzó el límite máximo de ${maxCharacters} libros.`,
            },
            409,
          )
        }
        nextUserId = requestedOwnerId
      }
    }

    const nextSkin =
      body.book_skin !== undefined
        ? VALID_SKINS.has(body.book_skin)
          ? body.book_skin
          : existing.book_skin
        : existing.book_skin

    const nextSkinReq = PROFESSION_SKIN_REQUIREMENTS[nextSkin]
    if (nextSkinReq && nextSkin !== existing.book_skin) {
      const ownerRow =
        existing.user_id === user.id
          ? user
          : await env.DB.prepare('SELECT id, main_character_name FROM users WHERE id = ?')
              .bind(existing.user_id)
              .first()
      const maxed = await getUserMaxedProfessions(env.DB, ownerRow || user)
      if (!maxed.includes(nextSkinReq.profId)) {
        return json(
          { error: `Necesitás el logro de ${nextSkinReq.label} al 300/300 para desbloquear esta skin.` },
          403,
        )
      }
    }

    const nextBookFormat =
      body.book_format !== undefined
        ? VALID_BOOK_FORMATS.has(body.book_format)
          ? body.book_format
          : existing.book_format || 'directo'
        : existing.book_format || 'directo'

    const nextRace = body.race !== undefined ? String(body.race).trim() : existing.race
    const nextClass =
      body.class_name !== undefined ? String(body.class_name).trim() : existing.class_name

    if (body.race !== undefined || body.class_name !== undefined) {
      const comboCheck = validateAllianceRaceClass(nextRace, nextClass)
      if (!comboCheck.valid) {
        return json({ error: comboCheck.error }, 400)
      }
    }

    const nowIso = new Date().toISOString()
    await env.DB.prepare(
      `UPDATE characters
       SET user_id = ?, name = ?, title = ?, race = ?, class_name = ?, faction = 'Alianza', avatar_url = ?,
           book_title = ?, book_subtitle = ?, book_skin = ?, book_format = ?, summary = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(
        nextUserId,
        body.name !== undefined ? String(body.name).trim().slice(0, 40) || existing.name : existing.name,
        body.title !== undefined ? String(body.title).trim().slice(0, 80) : existing.title,
        nextRace,
        nextClass,
        body.avatar_url !== undefined ? sanitizeUrl(body.avatar_url) : existing.avatar_url,
        body.book_title !== undefined
          ? String(body.book_title).trim().slice(0, 90) || existing.book_title
          : existing.book_title,
        body.book_subtitle !== undefined ? String(body.book_subtitle).trim().slice(0, 160) : existing.book_subtitle,
        nextSkin,
        nextBookFormat,
        body.summary !== undefined ? String(body.summary).trim().slice(0, 400) : existing.summary,
        nowIso,
        charId,
      )
      .run()

    const updated = await env.DB.prepare(
      `SELECT c.*, COALESCE(NULLIF(u.main_character_name, ''), c.name) as owner_username
       FROM characters c
       LEFT JOIN users u ON u.id = c.user_id
       WHERE c.id = ?`,
    )
      .bind(charId)
      .first()
    return json({ character: updated })
  }

  if (charMatch && method === 'DELETE') {
    const charId = decodeURIComponent(charMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const existing = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(charId).first()
    if (!existing) return json({ error: 'Personaje no encontrado.' }, 404)
    if (!canWriteBooks(user) || (existing.user_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'No tenés permiso para eliminar este personaje.' }, 403)
    }

    await env.DB.prepare('DELETE FROM book_chapters WHERE character_id = ?').bind(charId).run()
    await env.DB.prepare('DELETE FROM characters WHERE id = ?').bind(charId).run()
    return json({ ok: true })
  }

  // ---------- BOOK CHAPTERS ----------
  const addChapterMatch = path.match(/^\/api\/books\/([^/]+)\/chapters$/)
  if (addChapterMatch && method === 'POST') {
    const charId = decodeURIComponent(addChapterMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const character = await env.DB.prepare('SELECT * FROM characters WHERE id = ?').bind(charId).first()
    if (!character) return json({ error: 'Libro no encontrado.' }, 404)
    if (!canWriteBooks(user) || (character.user_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'Solo los miembros dueños del libro pueden agregar capítulos.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const title = String(body.title || '').trim()
    const subtitle = String(body.subtitle || '').trim().slice(0, 140)
    if (title.length < 2) return json({ error: 'El capítulo necesita un título.' }, 400)

    const maxOrderRow = await env.DB.prepare(
      'SELECT COALESCE(MAX(chapter_order), 0) as max_ord FROM book_chapters WHERE character_id = ?',
    )
      .bind(charId)
      .first()
    const nextOrder = Number(maxOrderRow?.max_ord || 0) + 1
    const chapId = `chap-${crypto.randomUUID()}`
    const nowIso = new Date().toISOString()

    await env.DB.prepare(
      `INSERT INTO book_chapters
       (id, character_id, chapter_order, title, subtitle, content, image_url, image_caption, published, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        chapId,
        charId,
        nextOrder,
        title.slice(0, 120),
        subtitle,
        String(body.content || '').slice(0, 20000),
        sanitizeUrl(body.image_url),
        String(body.image_caption || '').trim().slice(0, 180),
        body.published === false || body.published === 0 ? 0 : 1,
        nowIso,
        nowIso,
      )
      .run()

    await env.DB.prepare('UPDATE characters SET updated_at = ? WHERE id = ?').bind(nowIso, charId).run()
    const created = await env.DB.prepare('SELECT * FROM book_chapters WHERE id = ?').bind(chapId).first()
    return json({ chapter: created }, 201)
  }

  const chapterMatch = path.match(/^\/api\/chapters\/([^/]+)$/)
  if (chapterMatch && method === 'PATCH') {
    const chapId = decodeURIComponent(chapterMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const row = await env.DB.prepare(
      `SELECT ch.*, c.user_id as owner_id
       FROM book_chapters ch
       JOIN characters c ON c.id = ch.character_id
       WHERE ch.id = ?`,
    )
      .bind(chapId)
      .first()
    if (!row) return json({ error: 'Capítulo no encontrado.' }, 404)
    if (!canWriteBooks(user) || (row.owner_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'No tenés permiso para editar este capítulo.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const nowIso = new Date().toISOString()
    await env.DB.prepare(
      `UPDATE book_chapters
       SET title = ?, subtitle = ?, content = ?, image_url = ?, image_caption = ?, published = ?, updated_at = ?
       WHERE id = ?`,
    )
      .bind(
        body.title !== undefined ? String(body.title).trim().slice(0, 120) || row.title : row.title,
        body.subtitle !== undefined ? String(body.subtitle || '').trim().slice(0, 140) : row.subtitle || '',
        body.content !== undefined ? String(body.content).slice(0, 20000) : row.content,
        body.image_url !== undefined ? sanitizeUrl(body.image_url) : row.image_url,
        body.image_caption !== undefined ? String(body.image_caption).trim().slice(0, 180) : row.image_caption,
        body.published !== undefined ? (body.published ? 1 : 0) : row.published,
        nowIso,
        chapId,
      )
      .run()

    await env.DB.prepare('UPDATE characters SET updated_at = ? WHERE id = ?')
      .bind(nowIso, row.character_id)
      .run()

    const updated = await env.DB.prepare('SELECT * FROM book_chapters WHERE id = ?').bind(chapId).first()
    return json({ chapter: updated })
  }

  if (chapterMatch && method === 'DELETE') {
    const chapId = decodeURIComponent(chapterMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const row = await env.DB.prepare(
      `SELECT ch.id, c.user_id as owner_id
       FROM book_chapters ch
       JOIN characters c ON c.id = ch.character_id
       WHERE ch.id = ?`,
    )
      .bind(chapId)
      .first()
    if (!row) return json({ error: 'Capítulo no encontrado.' }, 404)
    if (!canWriteBooks(user) || (row.owner_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'No tenés permiso para borrar este capítulo.' }, 403)
    }

    await env.DB.prepare('DELETE FROM book_chapters WHERE id = ?').bind(chapId).run()
    return json({ ok: true })
  }

  // ---------- TABLÓN DE ANUNCIOS DE LA HERMANDAD (EVENTOS + PETICIONES C.O.D. -50%) ----------
  if (path === '/api/board' && method === 'GET') {
    const nowIso = new Date().toISOString()

    // Limpiar en segundo plano anuncios vencidos con más de 48hs para mantener D1 liviana
    const pruneBeforeIso = new Date(Date.now() - 48 * 60 * 60 * 1000).toISOString()
    ctx.waitUntil(
      env.DB.prepare('DELETE FROM board_posts WHERE expires_at < ?')
        .bind(pruneBeforeIso)
        .run()
        .catch(() => {}),
    )

    const [postsRes, contribRes, signupsRes] = await Promise.all([
      env.DB.prepare(
        `SELECT * FROM board_posts
         WHERE expires_at > ?
         ORDER BY
           CASE WHEN status = 'open' THEN 0 ELSE 1 END ASC,
           CASE WHEN type = 'event' THEN 0 ELSE 1 END ASC,
           CASE WHEN type = 'event' AND event_date_iso != '' THEN event_date_iso ELSE created_at END ASC,
           created_at DESC
         LIMIT 40`,
      )
        .bind(nowIso)
        .all(),
      env.DB.prepare(
        `SELECT c.* FROM board_contributions c
         JOIN board_posts p ON p.id = c.post_id
         WHERE p.expires_at > ?
         ORDER BY c.created_at ASC`,
      )
        .bind(nowIso)
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare(
        `SELECT s.* FROM board_event_signups s
         JOIN board_posts p ON p.id = s.post_id
         WHERE p.expires_at > ?
         ORDER BY s.group_number ASC, s.created_at ASC`,
      )
        .bind(nowIso)
        .all()
        .catch(() => ({ results: [] })),
    ])

    const contribByPost = new Map()
    for (const c of contribRes.results || []) {
      const list = contribByPost.get(c.post_id) || []
      list.push(c)
      contribByPost.set(c.post_id, list)
    }

    const signupsByPost = new Map()
    for (const s of signupsRes.results || []) {
      const list = signupsByPost.get(s.post_id) || []
      list.push({
        ...s,
        avatar_url: proxyBlizzardImageUrl(s.avatar_url || ''),
        is_streaming: Boolean(s.is_streaming),
      })
      signupsByPost.set(s.post_id, list)
    }

    function enrichBoardPostItems(p) {
      if (p.type !== 'request') {
        return {
          items: [],
          total_ah_copper: 0,
          total_cod_copper: 0,
          remaining_ah_copper: 0,
          remaining_cod_copper: 0,
        }
      }
      let parsed = []
      try {
        const raw = JSON.parse(p.items_json || '[]')
        if (Array.isArray(raw) && raw.length > 0) parsed = raw
      } catch {
        parsed = []
      }
      if (parsed.length === 0 && p.item_name) {
        parsed = [
          {
            item_id: Number(p.item_id || 0),
            item_name: p.item_name,
            item_category: p.item_category || 'Recurso',
            quantity_total: Math.max(1, Number(p.quantity_total || 1)),
            quantity_delivered: Math.max(0, Number(p.quantity_delivered || 0)),
            unit_ah_copper: Math.max(0, Number(p.unit_ah_copper || 0)),
            unit_cod_copper: Math.max(0, Number(p.unit_cod_copper || 0)),
          },
        ]
      }
      let totalAh = 0
      let totalCod = 0
      let remAh = 0
      let remCod = 0
      const items = parsed.map((it) => {
        const qtyTotal = Math.max(1, Math.floor(Number(it.quantity_total || 1)))
        const qtyDel = Math.min(qtyTotal, Math.max(0, Math.floor(Number(it.quantity_delivered || 0))))
        const qtyRem = Math.max(0, qtyTotal - qtyDel)
        const uAh = Math.max(0, Math.round(Number(it.unit_ah_copper || 0)))
        const uCod = Math.max(0, Math.round(Number(it.unit_cod_copper || 0)))
        totalAh += uAh * qtyTotal
        totalCod += uCod * qtyTotal
        remAh += uAh * qtyRem
        remCod += uCod * qtyRem
        return {
          item_id: Math.max(0, Math.floor(Number(it.item_id || 0))),
          item_name: String(it.item_name || '').trim(),
          item_category: String(it.item_category || 'Recurso').trim(),
          quantity_total: qtyTotal,
          quantity_delivered: qtyDel,
          unit_ah_copper: uAh,
          unit_cod_copper: uCod,
        }
      })
      return {
        items,
        total_ah_copper: totalAh,
        total_cod_copper: totalCod,
        remaining_ah_copper: remAh,
        remaining_cod_copper: remCod,
      }
    }

    const posts = (postsRes.results || []).map((p) => {
      let taggedCrafters
      try {
        taggedCrafters = JSON.parse(p.tagged_crafters_json || '[]')
        if (!Array.isArray(taggedCrafters)) taggedCrafters = []
      } catch {
        taggedCrafters = []
      }
      return {
        ...p,
        ...enrichBoardPostItems(p),
        author_avatar: proxyBlizzardImageUrl(p.author_avatar || ''),
        tagged_crafters: taggedCrafters,
        contributions: contribByPost.get(p.id) || [],
        signups: signupsByPost.get(p.id) || [],
      }
    })

    return json({ posts, now: nowIso }, 200, { 'Cache-Control': 'no-store' })
  }

  if (path === '/api/board' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para publicar en el tablón.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        {
          error:
            'Tu cuenta aún no está habilitada como Miembro. Pedile a un oficial que apruebe tu personaje.',
        },
        403,
      )
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const type = body.type === 'event' ? 'event' : 'request'
    if (type === 'event' && user.role !== 'admin') {
      return json(
        { error: 'Solo el Líder y los Oficiales pueden publicar eventos oficiales de la hermandad.' },
        403,
      )
    }

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()
    const id = `board-${crypto.randomUUID()}`

    const authorName = String(user.main_character_name || user.username || 'Miembro Starbomb').trim()

    if (type === 'event') {
      const title = String(body.title || '').trim().slice(0, 100)
      const description = String(body.description || '').trim().slice(0, 500)
      const eventDateRaw = String(body.event_date || '').trim()
      const eventTimeRaw = String(body.event_time || '').trim()
      const eventAtIsoRaw = String(body.event_at_iso || '').trim()
      const eventExpiresIsoRaw = String(body.event_expires_iso || '').trim()
      const eventLocation = String(body.event_location || '').trim().slice(0, 90)
      if (title.length < 3) {
        return json({ error: 'El evento necesita un título (mínimo 3 caracteres).' }, 400)
      }

      // Preferimos timestamps ISO UTC exactos enviados desde la zona horaria local del creador,
      // para que cada espectador vea automáticamente el evento en su propia hora local.
      let eventDateIso
      let eventExpiresMs
      let fallbackLabel

      const parsedEventAt = eventAtIsoRaw ? new Date(eventAtIsoRaw) : null
      const parsedExpiresAt = eventExpiresIsoRaw ? new Date(eventExpiresIsoRaw) : null

      if (
        parsedEventAt &&
        Number.isFinite(parsedEventAt.getTime()) &&
        parsedExpiresAt &&
        Number.isFinite(parsedExpiresAt.getTime())
      ) {
        eventDateIso = parsedEventAt.toISOString()
        eventExpiresMs = parsedExpiresAt.getTime()
        // Limitar expiración a un máximo razonable (48h después de la hora del evento) para evitar abusos
        const maxExpiresMs = parsedEventAt.getTime() + 48 * 60 * 60 * 1000
        if (eventExpiresMs > maxExpiresMs) eventExpiresMs = maxExpiresMs
        const dStr = eventDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
        fallbackLabel = dStr
          ? `${dStr[3]}/${dStr[2]}${/^\d{2}:\d{2}$/.test(eventTimeRaw) ? ` · ${eventTimeRaw} hs` : ''}`
          : eventDateIso.slice(0, 16).replace('T', ' ')
      } else {
        const dateMatch = eventDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
        if (!dateMatch) {
          return json({ error: 'Elegí una fecha válida para el evento.' }, 400)
        }
        const year = Number(dateMatch[1])
        const month = Number(dateMatch[2])
        const day = Number(dateMatch[3])
        const timeMatch = eventTimeRaw.match(/^(\d{2}):(\d{2})$/)
        const h = timeMatch ? Number(timeMatch[1]) : 22
        const min = timeMatch ? Number(timeMatch[2]) : 0
        eventDateIso = new Date(Date.UTC(year, month - 1, day, h, min, 0)).toISOString()
        eventExpiresMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0)
        fallbackLabel = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} · ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} UTC`
      }

      if (!Number.isFinite(eventExpiresMs) || eventExpiresMs <= nowMs) {
        return json({ error: 'La fecha del evento ya pasó. Elegí hoy o una fecha futura.' }, 400)
      }
      const expiresAt = new Date(eventExpiresMs).toISOString()
      const eventDateLabel = String(body.event_date_label || '').trim().slice(0, 60) || fallbackLabel

      const trackedAuthor = await env.DB.prepare(
        'SELECT avatar_url FROM tracked_characters WHERE name_key = ?',
      )
        .bind(normalizeCharacterKey(authorName))
        .first()
        .catch(() => null)
      const resolvedAvatar = sanitizeUrl(trackedAuthor?.avatar_url) || sanitizeUrl(user.avatar_url)

      await env.DB.prepare(
        `INSERT INTO board_posts
         (id, type, author_user_id, author_name, author_avatar, title, description, event_date_iso, event_date_label, event_location, status, expires_at, created_at)
         VALUES (?, 'event', ?, ?, ?, ?, ?, ?, ?, ?, 'open', ?, ?)`,
      )
        .bind(
          id,
          user.id,
          authorName,
          resolvedAvatar,
          title,
          description,
          eventDateIso,
          eventDateLabel,
          eventLocation,
          expiresAt,
          nowIso,
        )
        .run()

      const created = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(id).first()
      return json(
        {
          post: {
            ...created,
            author_avatar: proxyBlizzardImageUrl(created.author_avatar || ''),
            contributions: [],
            signups: [],
          },
        },
        201,
      )
    }

    // Tipo: Petición de recursos (1 o varios ítems · duración 24/48/72 hs · Contra Reembolso -50% Hermandad)
    const allowedDurations = new Set([24, 48, 72])
    const requestedDuration = Number(body.duration_hours)
    const durationHours = allowedDurations.has(requestedDuration) ? requestedDuration : 24
    const expiresAt = new Date(nowMs + durationHours * 60 * 60 * 1000).toISOString()
    const recipientCharacter =
      String(body.recipient_character || '').trim().slice(0, 40) || authorName
    const description = String(body.description || '').trim().slice(0, 280)

    const rawItems =
      Array.isArray(body.items) && body.items.length > 0
        ? body.items.slice(0, 15)
        : [
            {
              item_id: body.item_id,
              item_name: body.item_name,
              item_category: body.item_category,
              quantity_total: body.quantity_total,
              unit_ah_copper: body.unit_ah_copper,
              custom_price: body.custom_price,
            },
          ]

    // Pre-cargar precios AH para todos los item_id de catálogo en una sola consulta
    const catalogIds = [
      ...new Set(
        rawItems
          .filter((it) => !it?.custom_price)
          .map((it) => Math.max(0, Math.floor(Number(it?.item_id) || 0)))
          .filter((idNum) => idNum > 0),
      ),
    ]
    const ahById = new Map()
    if (catalogIds.length > 0) {
      const ph = catalogIds.map(() => '?').join(',')
      const ahRes = await env.DB.prepare(
        `SELECT item_id, price_copper FROM ah_prices WHERE item_id IN (${ph})`,
      )
        .bind(...catalogIds)
        .all()
        .catch(() => ({ results: [] }))
      for (const r of ahRes.results || []) {
        if (Number(r.price_copper) > 0) ahById.set(Number(r.item_id), Math.round(Number(r.price_copper)))
      }
    }

    const normalizedItems = []
    for (const raw of rawItems) {
      const iId = Math.max(0, Math.floor(Number(raw?.item_id) || 0))
      const iSpellId = Math.max(0, Math.floor(Number(raw?.spell_id) || 0))
      const iName = String(raw?.item_name || '').trim().slice(0, 80)
      const iCat = String(raw?.item_category || 'Recurso').trim().slice(0, 40)
      const iQty = Math.floor(Number(raw?.quantity_total) || 0)
      if (iName.length < 2) {
        return json({ error: 'Cada recurso de la lista debe tener un nombre (mínimo 2 caracteres).' }, 400)
      }
      if (!Number.isFinite(iQty) || iQty < 1 || iQty > 9999) {
        return json({ error: `La cantidad de "${iName}" debe estar entre 1 y 9999.` }, 400)
      }
      let uAh = Math.max(0, Math.round(Number(raw?.unit_ah_copper) || 0))
      if (iId > 0 && !raw?.custom_price && ahById.has(iId)) {
        uAh = ahById.get(iId)
      }
      const uCod = uAh > 0 ? Math.max(1, Math.round(uAh * 0.5)) : 0
      normalizedItems.push({
        item_id: iId,
        ...(iSpellId > 0 ? { spell_id: iSpellId } : {}),
        item_name: iName,
        item_category: iCat,
        quantity_total: iQty,
        quantity_delivered: 0,
        unit_ah_copper: uAh,
        unit_cod_copper: uCod,
      })
    }

    const firstItem = normalizedItems[0]
    const totalUnits = normalizedItems.reduce((acc, it) => acc + it.quantity_total, 0)
    const totalAhCopper = normalizedItems.reduce(
      (acc, it) => acc + it.unit_ah_copper * it.quantity_total,
      0,
    )
    const totalCodCopper = normalizedItems.reduce(
      (acc, it) => acc + it.unit_cod_copper * it.quantity_total,
      0,
    )
    const title =
      normalizedItems.length === 1
        ? `${firstItem.quantity_total} × ${firstItem.item_name}`
        : `Pedido de ${normalizedItems.length} recursos`
    const summaryItemName =
      normalizedItems.length === 1
        ? firstItem.item_name
        : normalizedItems.map((it) => `${it.quantity_total}× ${it.item_name}`).join(', ').slice(0, 140)
    const summaryCategory =
      normalizedItems.length === 1 ? firstItem.item_category : `${normalizedItems.length} recursos`

    const trackedRecipient = await env.DB.prepare(
      'SELECT avatar_url FROM tracked_characters WHERE name_key = ?',
    )
      .bind(normalizeCharacterKey(recipientCharacter))
      .first()
      .catch(() => null)
    const resolvedAvatar = sanitizeUrl(trackedRecipient?.avatar_url) || sanitizeUrl(user.avatar_url)

    const taggedCrafters = Array.isArray(body.tagged_crafters)
      ? body.tagged_crafters
          .slice(0, 8)
          .map((c) => {
            const name = String(c?.name || c || '').trim().slice(0, 40)
            const nameKey = normalizeCharacterKey(c?.name_key || name)
            return name ? { name, name_key: nameKey } : null
          })
          .filter(Boolean)
      : []

    await env.DB.prepare(
      `INSERT INTO board_posts
       (id, type, author_user_id, author_name, author_avatar, title, description, item_id, item_name, item_category,
        quantity_total, quantity_delivered, unit_ah_copper, unit_cod_copper, recipient_character, tagged_crafters_json, items_json, status, expires_at, created_at)
       VALUES (?, 'request', ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?, ?, ?, 'open', ?, ?)`,
    )
      .bind(
        id,
        user.id,
        authorName,
        resolvedAvatar,
        title,
        description,
        normalizedItems.length === 1 ? firstItem.item_id : 0,
        summaryItemName,
        summaryCategory,
        totalUnits,
        normalizedItems.length === 1 ? firstItem.unit_ah_copper : 0,
        normalizedItems.length === 1 ? firstItem.unit_cod_copper : 0,
        recipientCharacter,
        JSON.stringify(taggedCrafters),
        JSON.stringify(normalizedItems),
        expiresAt,
        nowIso,
      )
      .run()

    const created = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(id).first()
    return json(
      {
        post: {
          ...created,
          items: normalizedItems,
          total_ah_copper: totalAhCopper,
          total_cod_copper: totalCodCopper,
          remaining_ah_copper: totalAhCopper,
          remaining_cod_copper: totalCodCopper,
          author_avatar: proxyBlizzardImageUrl(created.author_avatar || ''),
          tagged_crafters: taggedCrafters,
          contributions: [],
          signups: [],
        },
      },
      201,
    )
  }

  const boardFulfillMatch = path.match(/^\/api\/board\/([^/]+)\/fulfill$/)
  if (boardFulfillMatch && method === 'POST') {
    const postId = decodeURIComponent(boardFulfillMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para tomar una petición.' }, 401)
    if (!canWriteBooks(user)) {
      return json({ error: 'Solo los Miembros aprobados pueden tomar peticiones del tablón.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const nowIso = new Date().toISOString()
    const post = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
    if (!post) return json({ error: 'Anuncio no encontrado.' }, 404)
    if (post.type !== 'request') {
      return json({ error: 'Este anuncio es un evento, no una petición de recursos.' }, 400)
    }
    if (post.expires_at <= nowIso) {
      return json({ error: 'Este anuncio ya expiró.' }, 410)
    }
    if (post.status === 'completed' || post.quantity_delivered >= post.quantity_total) {
      return json({ error: 'Esta petición ya fue entregada por completo.' }, 409)
    }

    let postItems = []
    try {
      const parsed = JSON.parse(post.items_json || '[]')
      if (Array.isArray(parsed) && parsed.length > 0) postItems = parsed
    } catch {
      postItems = []
    }
    if (postItems.length === 0) {
      postItems = [
        {
          item_id: Number(post.item_id || 0),
          item_name: post.item_name,
          item_category: post.item_category || 'Recurso',
          quantity_total: Math.max(1, Number(post.quantity_total || 1)),
          quantity_delivered: Math.max(0, Number(post.quantity_delivered || 0)),
          unit_ah_copper: Math.max(0, Number(post.unit_ah_copper || 0)),
          unit_cod_copper: Math.max(0, Number(post.unit_cod_copper || 0)),
        },
      ]
    }

    let qty = 0
    let codTotalCopper = 0
    const deliveredParts = []

    if (Array.isArray(body.deliveries) && body.deliveries.length > 0) {
      for (const d of body.deliveries) {
        const idx = Math.floor(Number(d?.index))
        const dq = Math.floor(Number(d?.quantity) || 0)
        if (!Number.isFinite(idx) || idx < 0 || idx >= postItems.length || dq <= 0) continue
        const item = postItems[idx]
        const rem = Math.max(0, Number(item.quantity_total) - Number(item.quantity_delivered || 0))
        if (dq > rem) {
          return json(
            { error: `De "${item.item_name}" solo faltan ${rem} unidades.` },
            400,
          )
        }
        item.quantity_delivered = Number(item.quantity_delivered || 0) + dq
        qty += dq
        codTotalCopper += Math.max(0, Number(item.unit_cod_copper || 0)) * dq
        deliveredParts.push(`${dq}× ${item.item_name}`)
      }
      if (qty < 1) {
        return json({ error: 'Indicá al menos 1 unidad para entregar.' }, 400)
      }
    } else {
      const remaining = Math.max(0, Number(post.quantity_total) - Number(post.quantity_delivered))
      qty = Math.floor(Number(body.quantity) || 0)
      if (!Number.isFinite(qty) || qty < 1 || qty > remaining) {
        return json(
          { error: `Podés entregar entre 1 y ${remaining} unidades restantes.` },
          400,
        )
      }
      // Distribuir sobre los ítems (si es 1 ítem, es directo)
      let left = qty
      for (const item of postItems) {
        if (left <= 0) break
        const rem = Math.max(0, Number(item.quantity_total) - Number(item.quantity_delivered || 0))
        const take = Math.min(rem, left)
        if (take > 0) {
          item.quantity_delivered = Number(item.quantity_delivered || 0) + take
          codTotalCopper += Math.max(0, Number(item.unit_cod_copper || 0)) * take
          deliveredParts.push(`${take}× ${item.item_name}`)
          left -= take
        }
      }
    }

    const contributorName =
      String(body.contributor_name || '').trim().slice(0, 40) ||
      String(user.main_character_name || user.username || 'Miembro Starbomb').trim()
    const userNote = String(body.note || '').trim().slice(0, 120)
    const summaryNote =
      postItems.length > 1
        ? [deliveredParts.join(', '), userNote].filter(Boolean).join(' · ').slice(0, 220)
        : userNote

    const newTotalDelivered = postItems.reduce(
      (acc, it) => acc + Math.max(0, Number(it.quantity_delivered || 0)),
      0,
    )
    const allCompleted = postItems.every(
      (it) => Number(it.quantity_delivered || 0) >= Number(it.quantity_total || 1),
    )

    const updateRes = await env.DB.prepare(
      `UPDATE board_posts
       SET quantity_delivered = ?,
           items_json = ?,
           status = ?,
           completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END
       WHERE id = ?
         AND type = 'request'
         AND status = 'open'
         AND quantity_delivered = ?
         AND expires_at > ?`,
    )
      .bind(
        newTotalDelivered,
        JSON.stringify(postItems),
        allCompleted ? 'completed' : 'open',
        allCompleted ? 'completed' : 'open',
        nowIso,
        postId,
        Number(post.quantity_delivered || 0),
        nowIso,
      )
      .run()

    if (!updateRes?.meta?.changes) {
      return json(
        { error: 'Otro miembro acaba de tomar parte de esta petición. Actualizá el tablón.' },
        409,
      )
    }

    const contribId = `bcon-${crypto.randomUUID()}`
    await env.DB.prepare(
      `INSERT INTO board_contributions
       (id, post_id, contributor_user_id, contributor_name, quantity, cod_total_copper, note, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(contribId, postId, user.id, contributorName, qty, codTotalCopper, summaryNote, nowIso)
      .run()

    const [updatedPost, contribList] = await Promise.all([
      env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first(),
      env.DB.prepare(
        'SELECT * FROM board_contributions WHERE post_id = ? ORDER BY created_at ASC',
      )
        .bind(postId)
        .all(),
    ])

    return json({
      post: {
        ...updatedPost,
        items: postItems,
        author_avatar: proxyBlizzardImageUrl(updatedPost.author_avatar || ''),
        contributions: contribList.results || [],
      },
      codTotalCopper,
      deliveredQty: qty,
    })
  }

  const boardSignupMatch = path.match(/^\/api\/board\/([^/]+)\/signup$/)
  if (boardSignupMatch && method === 'POST') {
    const postId = decodeURIComponent(boardSignupMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para participar en este evento.' }, 401)
    if (!canWriteBooks(user)) {
      return json({ error: 'Solo los Miembros aprobados pueden inscribirse a eventos.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const nowIso = new Date().toISOString()
    const post = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
    if (!post) return json({ error: 'Evento no encontrado.' }, 404)
    if (post.type !== 'event') {
      return json({ error: 'Este anuncio no es un evento.' }, 400)
    }
    if (post.expires_at <= nowIso) {
      return json({ error: 'Este evento ya cerró.' }, 410)
    }

    // Buscar personaje del miembro en tracked_characters para tomar automáticamente su rol, clase y retrato
    const requestedChar = String(body.character_name || '').trim().slice(0, 40)
    const fallbackName = String(user.main_character_name || user.username || 'Miembro Starbomb').trim()
    let tracked = null
    if (requestedChar) {
      tracked = await env.DB.prepare(
        'SELECT name_key, display_name, class_name, avatar_url, role FROM tracked_characters WHERE name_key = ?',
      )
        .bind(normalizeCharacterKey(requestedChar))
        .first()
        .catch(() => null)
    }
    if (!tracked) {
      tracked = await env.DB.prepare(
        `SELECT name_key, display_name, class_name, avatar_url, role
         FROM tracked_characters
         WHERE owner_user_id = ? OR name_key = ?
         ORDER BY level DESC
         LIMIT 1`,
      )
        .bind(user.id, normalizeCharacterKey(fallbackName))
        .first()
        .catch(() => null)
    }

    const validRoles = new Set(['tank', 'healer', 'dps'])
    const groupCaps = { tank: 1, healer: 1, dps: 3 }

    // Usa el rol elegido si fue enviado explícitamente (ej. off-spec), o el rol real de la Armería por defecto
    const autoRole = tracked?.role && validRoles.has(tracked.role) ? tracked.role : ''
    const requestedRole = validRoles.has(body.role) ? body.role : ''
    const finalRole = requestedRole || autoRole || 'dps'
    const finalCharName = tracked?.display_name || requestedChar || fallbackName
    const finalCharKey = tracked?.name_key || normalizeCharacterKey(finalCharName)
    const finalClassName = tracked?.class_name || ''
    const finalAvatar = sanitizeUrl(tracked?.avatar_url) || sanitizeUrl(user.avatar_url)
    const isStreaming = body.is_streaming === true || body.is_streaming === 1 || body.is_streaming === 'true' ? 1 : 0

    // Contar cupos por grupo excluyendo una inscripción previa del mismo usuario (permite cambiar de grupo)
    const { results: existingSignups } = await env.DB.prepare(
      'SELECT user_id, role, group_number FROM board_event_signups WHERE post_id = ?',
    )
      .bind(postId)
      .all()

    const others = (existingSignups || []).filter((s) => s.user_id !== user.id)
    const countRoleInGroup = (groupNum) =>
      others.filter((s) => Number(s.group_number || 1) === groupNum && s.role === finalRole).length

    const requestedGroup = Math.floor(Number(body.group_number) || 0)
    const maxExistingGroup = others.reduce((acc, s) => Math.max(acc, Number(s.group_number || 1)), 1)
    let assignedGroup

    if (requestedGroup >= 1 && requestedGroup <= maxExistingGroup + 1) {
      if (countRoleInGroup(requestedGroup) >= groupCaps[finalRole]) {
        const roleEs = finalRole === 'tank' ? 'Tank' : finalRole === 'healer' ? 'Healer' : 'DPS'
        return json(
          {
            error: `El Grupo ${requestedGroup} ya tiene completo el cupo de ${roleEs} (${groupCaps[finalRole]}/${groupCaps[finalRole]}). Elegí otro grupo con cupo.`,
          },
          409,
        )
      }
      assignedGroup = requestedGroup
    } else {
      // Asignación automática: busca el primer grupo con cupo para el rol; si todos están llenos, crea uno nuevo
      let found = 0
      for (let g = 1; g <= maxExistingGroup; g += 1) {
        if (countRoleInGroup(g) < groupCaps[finalRole]) {
          found = g
          break
        }
      }
      assignedGroup = found || maxExistingGroup + 1
    }

    const signupId = `bsig-${crypto.randomUUID()}`
    await env.DB.prepare(
      `INSERT INTO board_event_signups
       (id, post_id, user_id, character_name, character_key, class_name, avatar_url, role, group_number, is_streaming, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(post_id, user_id) DO UPDATE SET
         character_name = excluded.character_name,
         character_key = excluded.character_key,
         class_name = excluded.class_name,
         avatar_url = excluded.avatar_url,
         role = excluded.role,
         group_number = excluded.group_number,
         is_streaming = excluded.is_streaming`,
    )
      .bind(
        signupId,
        postId,
        user.id,
        finalCharName,
        finalCharKey,
        finalClassName,
        finalAvatar,
        finalRole,
        assignedGroup,
        isStreaming,
        nowIso,
      )
      .run()

    const { results: updatedSignups } = await env.DB.prepare(
      'SELECT * FROM board_event_signups WHERE post_id = ? ORDER BY group_number ASC, created_at ASC',
    )
      .bind(postId)
      .all()

    return json({
      groupNumber: assignedGroup,
      role: finalRole,
      signups: (updatedSignups || []).map((s) => ({
        ...s,
        avatar_url: proxyBlizzardImageUrl(s.avatar_url || ''),
        is_streaming: Boolean(s.is_streaming),
      })),
    })
  }

  if (boardSignupMatch && method === 'DELETE') {
    const postId = decodeURIComponent(boardSignupMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)
    if (!canWriteBooks(user)) return json({ error: 'Permiso insuficiente.' }, 403)

    await env.DB.prepare(
      'DELETE FROM board_event_signups WHERE post_id = ? AND user_id = ?',
    )
      .bind(postId, user.id)
      .run()

    const { results: updatedSignups } = await env.DB.prepare(
      'SELECT * FROM board_event_signups WHERE post_id = ? ORDER BY group_number ASC, created_at ASC',
    )
      .bind(postId)
      .all()

    return json({
      ok: true,
      signups: (updatedSignups || []).map((s) => ({
        ...s,
        avatar_url: proxyBlizzardImageUrl(s.avatar_url || ''),
        is_streaming: Boolean(s.is_streaming),
      })),
    })
  }

  const boardItemMatch = path.match(/^\/api\/board\/([^/]+)$/)
  if (boardItemMatch && method === 'PUT') {
    const postId = decodeURIComponent(boardItemMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para editar este anuncio.' }, 401)

    const post = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
    if (!post) return json({ error: 'Anuncio no encontrado.' }, 404)
    if (!canWriteBooks(user) || (post.author_user_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'Solo el autor o un Oficial puede editar este anuncio.' }, 403)
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const nowMs = Date.now()
    const nowIso = new Date(nowMs).toISOString()

    if (post.type === 'event') {
      const title = String(body.title || '').trim().slice(0, 100)
      const description = String(body.description || '').trim().slice(0, 500)
      const eventDateRaw = String(body.event_date || '').trim()
      const eventTimeRaw = String(body.event_time || '').trim()
      const eventAtIsoRaw = String(body.event_at_iso || '').trim()
      const eventExpiresIsoRaw = String(body.event_expires_iso || '').trim()
      const eventLocation = String(body.event_location || '').trim().slice(0, 90)
      if (title.length < 3) {
        return json({ error: 'El evento necesita un título (mínimo 3 caracteres).' }, 400)
      }

      let eventDateIso = post.event_date_iso
      let eventExpiresMs = new Date(post.expires_at).getTime()
      let fallbackLabel = post.event_date_label || ''

      const parsedEventAt = eventAtIsoRaw ? new Date(eventAtIsoRaw) : null
      const parsedExpiresAt = eventExpiresIsoRaw ? new Date(eventExpiresIsoRaw) : null

      if (
        parsedEventAt &&
        Number.isFinite(parsedEventAt.getTime()) &&
        parsedExpiresAt &&
        Number.isFinite(parsedExpiresAt.getTime())
      ) {
        eventDateIso = parsedEventAt.toISOString()
        eventExpiresMs = parsedExpiresAt.getTime()
        const maxExpiresMs = parsedEventAt.getTime() + 48 * 60 * 60 * 1000
        if (eventExpiresMs > maxExpiresMs) eventExpiresMs = maxExpiresMs
        const dStr = eventDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
        fallbackLabel = dStr
          ? `${dStr[3]}/${dStr[2]}${/^\d{2}:\d{2}$/.test(eventTimeRaw) ? ` · ${eventTimeRaw} hs` : ''}`
          : eventDateIso.slice(0, 16).replace('T', ' ')
      } else if (eventDateRaw) {
        const dateMatch = eventDateRaw.match(/^(\d{4})-(\d{2})-(\d{2})$/)
        if (!dateMatch) {
          return json({ error: 'Elegí una fecha válida para el evento.' }, 400)
        }
        const year = Number(dateMatch[1])
        const month = Number(dateMatch[2])
        const day = Number(dateMatch[3])
        const timeMatch = eventTimeRaw.match(/^(\d{2}):(\d{2})$/)
        const h = timeMatch ? Number(timeMatch[1]) : 22
        const min = timeMatch ? Number(timeMatch[2]) : 0
        eventDateIso = new Date(Date.UTC(year, month - 1, day, h, min, 0)).toISOString()
        eventExpiresMs = Date.UTC(year, month - 1, day + 1, 0, 0, 0)
        fallbackLabel = `${String(day).padStart(2, '0')}/${String(month).padStart(2, '0')} · ${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')} UTC`
      }

      if (!Number.isFinite(eventExpiresMs) || eventExpiresMs <= nowMs) {
        return json({ error: 'La fecha del evento ya pasó. Elegí hoy o una fecha futura.' }, 400)
      }
      const expiresAt = new Date(eventExpiresMs).toISOString()
      const eventDateLabel = String(body.event_date_label || '').trim().slice(0, 60) || fallbackLabel

      await env.DB.prepare(
        `UPDATE board_posts
         SET title = ?, description = ?, event_date_iso = ?, event_date_label = ?, event_location = ?, expires_at = ?
         WHERE id = ?`,
      )
        .bind(title, description, eventDateIso, eventDateLabel, eventLocation, expiresAt, postId)
        .run()

      const updated = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
      return json({
        post: {
          ...updated,
          author_avatar: proxyBlizzardImageUrl(updated.author_avatar || ''),
        },
      })
    }

    // Edición de Petición de recursos
    if (post.status === 'completed') {
      return json({ error: 'No se puede editar una petición que ya fue completada.' }, 409)
    }

    const allowedDurations = new Set([24, 48, 72])
    const requestedDuration = Number(body.duration_hours)
    const expiresAt = allowedDurations.has(requestedDuration)
      ? new Date(nowMs + requestedDuration * 60 * 60 * 1000).toISOString()
      : post.expires_at

    const recipientCharacter =
      String(body.recipient_character || '').trim().slice(0, 40) ||
      post.recipient_character ||
      post.author_name
    const description = String(body.description || '').trim().slice(0, 280)

    let existingItems = []
    try {
      const parsed = JSON.parse(post.items_json || '[]')
      if (Array.isArray(parsed) && parsed.length > 0) existingItems = parsed
    } catch {
      existingItems = []
    }
    if (existingItems.length === 0) {
      existingItems = [
        {
          item_id: Number(post.item_id || 0),
          item_name: post.item_name,
          item_category: post.item_category || 'Recurso',
          quantity_total: Math.max(1, Number(post.quantity_total || 1)),
          quantity_delivered: Math.max(0, Number(post.quantity_delivered || 0)),
          unit_ah_copper: Math.max(0, Number(post.unit_ah_copper || 0)),
          unit_cod_copper: Math.max(0, Number(post.unit_cod_copper || 0)),
        },
      ]
    }

    const rawItems =
      Array.isArray(body.items) && body.items.length > 0 ? body.items.slice(0, 15) : existingItems

    const catalogIds = [
      ...new Set(
        rawItems
          .filter((it) => !it?.custom_price)
          .map((it) => Math.max(0, Math.floor(Number(it?.item_id) || 0)))
          .filter((idNum) => idNum > 0),
      ),
    ]
    const ahById = new Map()
    if (catalogIds.length > 0) {
      const ph = catalogIds.map(() => '?').join(',')
      const ahRes = await env.DB.prepare(
        `SELECT item_id, price_copper FROM ah_prices WHERE item_id IN (${ph})`,
      )
        .bind(...catalogIds)
        .all()
        .catch(() => ({ results: [] }))
      for (const r of ahRes.results || []) {
        if (Number(r.price_copper) > 0) ahById.set(Number(r.item_id), Math.round(Number(r.price_copper)))
      }
    }

    // Preservar entregas ya registradas por ítem (por clave item_id + nombre normalizado)
    const deliveredByKey = new Map()
    for (const ex of existingItems) {
      const k = `${Number(ex.item_id || 0)}::${normalizeCharacterKey(ex.item_name || '')}`
      const prevDel = Math.max(0, Math.floor(Number(ex.quantity_delivered) || 0))
      if (prevDel > 0) deliveredByKey.set(k, (deliveredByKey.get(k) || 0) + prevDel)
    }

    const normalizedItems = []
    for (const raw of rawItems) {
      const iId = Math.max(0, Math.floor(Number(raw?.item_id) || 0))
      const iSpellId = Math.max(0, Math.floor(Number(raw?.spell_id) || 0))
      const iName = String(raw?.item_name || '').trim().slice(0, 80)
      const iCat = String(raw?.item_category || 'Recurso').trim().slice(0, 40)
      const iQty = Math.floor(Number(raw?.quantity_total) || 0)
      if (iName.length < 2) {
        return json({ error: 'Cada recurso de la lista debe tener un nombre (mínimo 2 caracteres).' }, 400)
      }
      if (!Number.isFinite(iQty) || iQty < 1 || iQty > 9999) {
        return json({ error: `La cantidad de "${iName}" debe estar entre 1 y 9999.` }, 400)
      }
      const k = `${iId}::${normalizeCharacterKey(iName)}`
      const alreadyDelivered = deliveredByKey.get(k) || 0
      if (alreadyDelivered > 0) deliveredByKey.delete(k)
      if (iQty < alreadyDelivered) {
        return json(
          { error: `De "${iName}" ya se entregaron ${alreadyDelivered} unidades; no podés bajar la cantidad por debajo de eso.` },
          400,
        )
      }
      let uAh = Math.max(0, Math.round(Number(raw?.unit_ah_copper) || 0))
      if (iId > 0 && !raw?.custom_price && ahById.has(iId)) {
        uAh = ahById.get(iId)
      }
      const uCod = uAh > 0 ? Math.max(1, Math.round(uAh * 0.5)) : 0
      normalizedItems.push({
        item_id: iId,
        ...(iSpellId > 0 ? { spell_id: iSpellId } : {}),
        item_name: iName,
        item_category: iCat,
        quantity_total: iQty,
        quantity_delivered: alreadyDelivered,
        unit_ah_copper: uAh,
        unit_cod_copper: uCod,
      })
    }

    // Si algún ítem con entregas previas fue quitado de la lista, rechazar para no perder trazabilidad
    if (deliveredByKey.size > 0) {
      return json(
        { error: 'No podés quitar un recurso que ya tiene entregas registradas.' },
        400,
      )
    }

    const firstItem = normalizedItems[0]
    const totalUnits = normalizedItems.reduce((acc, it) => acc + it.quantity_total, 0)
    const totalDelivered = normalizedItems.reduce((acc, it) => acc + it.quantity_delivered, 0)
    const allCompleted = normalizedItems.every((it) => it.quantity_delivered >= it.quantity_total)
    const title =
      normalizedItems.length === 1
        ? `${firstItem.quantity_total} × ${firstItem.item_name}`
        : `Pedido de ${normalizedItems.length} recursos`
    const summaryItemName =
      normalizedItems.length === 1
        ? firstItem.item_name
        : normalizedItems.map((it) => `${it.quantity_total}× ${it.item_name}`).join(', ').slice(0, 140)
    const summaryCategory =
      normalizedItems.length === 1 ? firstItem.item_category : `${normalizedItems.length} recursos`

    const taggedCrafters = Array.isArray(body.tagged_crafters)
      ? body.tagged_crafters
          .slice(0, 8)
          .map((c) => {
            const name = String(c?.name || c || '').trim().slice(0, 40)
            const nameKey = normalizeCharacterKey(c?.name_key || name)
            return name ? { name, name_key: nameKey } : null
          })
          .filter(Boolean)
      : (() => {
          try {
            return JSON.parse(post.tagged_crafters_json || '[]')
          } catch {
            return []
          }
        })()

    const trackedRecipient = await env.DB.prepare(
      'SELECT avatar_url FROM tracked_characters WHERE name_key = ?',
    )
      .bind(normalizeCharacterKey(recipientCharacter))
      .first()
      .catch(() => null)
    const resolvedAvatar =
      sanitizeUrl(trackedRecipient?.avatar_url) || sanitizeUrl(post.author_avatar) || sanitizeUrl(user.avatar_url)

    await env.DB.prepare(
      `UPDATE board_posts
       SET title = ?,
           description = ?,
           author_avatar = ?,
           item_id = ?,
           item_name = ?,
           item_category = ?,
           quantity_total = ?,
           quantity_delivered = ?,
           unit_ah_copper = ?,
           unit_cod_copper = ?,
           recipient_character = ?,
           tagged_crafters_json = ?,
           items_json = ?,
           status = ?,
           completed_at = CASE WHEN ? = 'completed' THEN ? ELSE completed_at END,
           expires_at = ?
       WHERE id = ?`,
    )
      .bind(
        title,
        description,
        resolvedAvatar,
        normalizedItems.length === 1 ? firstItem.item_id : 0,
        summaryItemName,
        summaryCategory,
        totalUnits,
        totalDelivered,
        normalizedItems.length === 1 ? firstItem.unit_ah_copper : 0,
        normalizedItems.length === 1 ? firstItem.unit_cod_copper : 0,
        recipientCharacter,
        JSON.stringify(taggedCrafters),
        JSON.stringify(normalizedItems),
        allCompleted ? 'completed' : 'open',
        allCompleted ? 'completed' : 'open',
        nowIso,
        expiresAt,
        postId,
      )
      .run()

    const updated = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
    return json({
      post: {
        ...updated,
        items: normalizedItems,
        author_avatar: proxyBlizzardImageUrl(updated.author_avatar || ''),
        tagged_crafters: taggedCrafters,
      },
    })
  }

  if (boardItemMatch && method === 'DELETE') {
    const postId = decodeURIComponent(boardItemMatch[1])
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const post = await env.DB.prepare('SELECT * FROM board_posts WHERE id = ?').bind(postId).first()
    if (!post) return json({ error: 'Anuncio no encontrado.' }, 404)
    if (!canWriteBooks(user) || (post.author_user_id !== user.id && user.role !== 'admin')) {
      return json({ error: 'Solo el autor o un Oficial puede retirar este anuncio.' }, 403)
    }

    await env.DB.prepare('DELETE FROM board_event_signups WHERE post_id = ?').bind(postId).run()
    await env.DB.prepare('DELETE FROM board_contributions WHERE post_id = ?').bind(postId).run()
    await env.DB.prepare('DELETE FROM board_posts WHERE id = ?').bind(postId).run()
    return json({ ok: true })
  }

  // ---------- CRÓNICAS DE HERMANDAD (BLIZZARD API + DISCORD SOLO LECTURA) ----------
  if (path === '/api/discord-logs' && method === 'GET') {
    const configured = isDiscordConfigured(env)
    const blizzardConfigured = isBlizzardConfigured(env)
    const lastSyncRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'last_discord_sync'",
    ).first()
    const lastGuildSyncRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'last_guild_sync'",
    ).first()
    const channelNameRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'discord_channel_name'",
    ).first()
    const lastSync = lastGuildSyncRow?.value || lastSyncRow?.value || null
    const detectedChannelName = blizzardConfigured && !configured
      ? 'WoW Forever · EU-RP'
      : channelNameRow?.value || env.DISCORD_CHANNEL_NAME || '#cronicas-rol'

    // Si Blizzard está configurado y pasaron más de 30 min, refresca progresos (nivel, profesiones, equipo) en segundo plano
    if (blizzardConfigured) {
      const guildStale =
        !lastGuildSyncRow?.value ||
        Date.now() - new Date(lastGuildSyncRow.value).getTime() > AH_SYNC_INTERVAL_MS
      if (guildStale) {
        ctx.waitUntil(
          syncBlizzardGuildRoster(env).catch((err) => {
            console.error(JSON.stringify({ event: 'blizzard_chronicles_sync_error', error: String(err) }))
          }),
        )
      }
    }

    // Si Discord está configurado y pasaron más de 5 minutos, refresca en segundo plano
    if (configured) {
      const stale =
        !lastSyncRow?.value || Date.now() - new Date(lastSyncRow.value).getTime() > 5 * 60 * 1000
      if (stale) {
        ctx.waitUntil(
          syncDiscordChannelReadOnly(env).catch((err) => {
            console.error(JSON.stringify({ event: 'discord_sync_error', error: String(err) }))
          }),
        )
      }
    }

    const author = (url.searchParams.get('author') || '').trim().toLowerCase()
    const category = (url.searchParams.get('category') || '').trim().toLowerCase()
    const q = (url.searchParams.get('q') || '').trim().toLowerCase()

    const { results } = await env.DB.prepare(
      'SELECT * FROM discord_logs ORDER BY posted_at DESC LIMIT 120',
    ).all()

    const allLogs = (results || []).map((row) => ({
      ...row,
      author_avatar: proxyBlizzardImageUrl(row.author_avatar || ''),
      attachments: (() => {
        try {
          return JSON.parse(row.attachments_json || '[]')
        } catch {
          return []
        }
      })(),
    }))

    const authors = [...new Set(allLogs.map((l) => l.character_tag || l.author_name))].sort()

    let filtered = allLogs
    if (author) {
      filtered = filtered.filter(
        (l) =>
          l.author_name.toLowerCase() === author || (l.character_tag || '').toLowerCase() === author,
      )
    }
    if (category && category !== 'all') {
      filtered = filtered.filter((l) => l.category.toLowerCase() === category)
    }
    if (q) {
      filtered = filtered.filter(
        (l) =>
          l.content.toLowerCase().includes(q) ||
          l.author_name.toLowerCase().includes(q) ||
          (l.character_tag || '').toLowerCase().includes(q),
      )
    }

    return jsonCached(
      request,
      {
        logs: filtered,
        authors,
        discordConfigured: configured,
        blizzardConfigured,
        channelName: detectedChannelName,
        lastSync,
      },
      { maxAge: 120, swr: 300 },
    )
  }

  if (path === '/api/discord-logs/sync' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los administradores pueden forzar la sincronización de Crónicas.' }, 403)
    }
    try {
      let guildResult = null
      let discordResult = null
      if (isBlizzardConfigured(env)) {
        guildResult = await syncBlizzardGuildRoster(env)
      }
      if (isDiscordConfigured(env)) {
        discordResult = await syncDiscordChannelReadOnly(env)
      }
      if (!guildResult && !discordResult) {
        return json({
          synced: false,
          count: 0,
          message: 'No hay credenciales de Blizzard ni de Discord configuradas todavía.',
        })
      }
      return json({
        synced: true,
        count: (guildResult?.chroniclesCreated || 0) + (discordResult?.count || 0),
        profilesUpdated: guildResult?.membersCount || discordResult?.profilesUpdated || 0,
        equipmentFetched: guildResult?.equipmentFetched || 0,
        blizzardSynced: Boolean(guildResult?.synced),
        discordSynced: Boolean(discordResult?.synced),
      })
    } catch (err) {
      console.error(JSON.stringify({ event: 'chronicles_manual_sync_failed', error: String(err) }))
      return json({ error: err.message || 'No se pudieron sincronizar las Crónicas.' }, 502)
    }
  }

  // ---------- PERFILES AUTOMÁTICOS (WOW FOREVER TRACKER DESDE DISCORD) ----------
  if (path === '/api/profiles' && method === 'GET') {
    const configured = isDiscordConfigured(env)
    const lastSyncRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'last_discord_sync'",
    ).first()
    const channelNameRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'discord_channel_name'",
    ).first()

    let rows = []
    try {
      const res = await env.DB.prepare(
        'SELECT * FROM tracked_characters ORDER BY last_seen_at DESC',
      ).all()
      rows = res.results || []
    } catch {
      await env.DB.prepare(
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
      ).run()
    }

    // Si todavía está vacío pero ya hay logs reales en discord_logs, reconstruye automáticamente una vez
    if (rows.length === 0) {
      const backfilled = await backfillTrackedCharactersFromLogs(env.DB)
      if (backfilled > 0) {
        const res = await env.DB.prepare(
          'SELECT * FROM tracked_characters ORDER BY last_seen_at DESC',
        ).all()
        rows = res.results || []
      }
    }

    // Cruzar con Grimorios/Libros de /biblioteca por nombre de personaje
    const { results: books } = await env.DB.prepare(
      'SELECT id, name, race, class_name, book_title, book_skin, avatar_url FROM characters',
    ).all()
    const booksByName = new Map()
    for (const b of books || []) {
      booksByName.set(normalizeCharacterKey(b.name), b)
    }

    const q = (url.searchParams.get('q') || '').trim().toLowerCase()
    const profFilter = (url.searchParams.get('profession') || '').trim().toLowerCase()

    let profiles = rows.map((row) => {
      const parsed = parseTrackedProfileRow(row)
      const linkedBook = booksByName.get(parsed.name_key) || null
      return {
        ...parsed,
        avatar_url: parsed.avatar_url || linkedBook?.avatar_url || '',
        book: linkedBook
          ? {
              id: linkedBook.id,
              book_title: linkedBook.book_title,
              race: linkedBook.race,
              class_name: linkedBook.class_name,
              book_skin: linkedBook.book_skin,
            }
          : null,
      }
    })

    if (profFilter && profFilter !== 'all') {
      profiles = profiles.filter((p) => p.professions.some((pr) => pr.id === profFilter))
    }
    if (q) {
      profiles = profiles.filter(
        (p) =>
          p.display_name.toLowerCase().includes(q) ||
          p.professions.some((pr) => pr.name.toLowerCase().includes(q)) ||
          (p.book?.class_name || '').toLowerCase().includes(q),
      )
    }

    return jsonCached(
      request,
      {
        profiles,
        totalTracked: rows.length,
        discordConfigured: configured,
        channelName: channelNameRow?.value || env.DISCORD_CHANNEL_NAME || '#cronicas-rol',
        lastSync: lastSyncRow?.value || null,
      },
      { maxAge: 120, swr: 300 },
    )
  }

  // ---------- MIEMBROS DE LA HERMANDAD (PERFILES POR PERSONA + ALTERS + BLIZZARD API) ----------
  if (path === '/api/members' && method === 'GET') {
    const configured = isDiscordConfigured(env)
    const blizzardConfigured = isBlizzardConfigured(env)

    const [
      metaRes,
      usersRes,
      charsRes,
      trackedRes,
      iconMap,
      achievementTotalsByUser,
    ] = await Promise.all([
      env.DB.prepare(
        `SELECT key, value FROM guild_meta
         WHERE key IN ('last_guild_sync', 'guild_sync_source', 'last_discord_sync', 'discord_channel_name')`,
      ).all(),
      env.DB.prepare(
        `SELECT id, main_character_name, role, created_at
         FROM users
         WHERE role IN ('member', 'admin')
         ORDER BY CASE role WHEN 'admin' THEN 0 ELSE 1 END, created_at ASC`,
      ).all(),
      env.DB.prepare(
        `SELECT c.id, c.user_id, c.name, c.title, c.race, c.class_name, c.avatar_url,
                c.book_title, c.book_skin, c.updated_at,
                (SELECT COUNT(*) FROM book_chapters ch WHERE ch.character_id = c.id AND ch.published = 1) as chapter_count
         FROM characters c
         ORDER BY c.updated_at DESC`,
      ).all(),
      env.DB.prepare('SELECT * FROM tracked_characters ORDER BY last_seen_at DESC')
        .all()
        .catch(() => ({ results: [] })),
      loadItemIconsMap(env.DB),
      loadAchievementTotalsByUser(env.DB),
    ])

    const metaMap = new Map((metaRes.results || []).map((r) => [r.key, r.value]))
    const lastGuildSync = metaMap.get('last_guild_sync') || null
    const guildSourceRow = { value: metaMap.get('guild_sync_source') || '' }
    const lastDiscordSyncRow = { value: metaMap.get('last_discord_sync') || '' }
    const channelNameRow = { value: metaMap.get('discord_channel_name') || '' }

    if (blizzardConfigured) {
      const stale =
        !lastGuildSync || Date.now() - new Date(lastGuildSync).getTime() > AH_SYNC_INTERVAL_MS
      if (stale) {
        ctx.waitUntil(
          syncBlizzardGuildRoster(env).catch((err) => {
            console.error(JSON.stringify({ event: 'blizzard_guild_sync_error', error: String(err) }))
          }),
        )
      }
    }

    const userRows = usersRes.results || []
    const charRows = charsRes.results || []
    let trackedRows = trackedRes.results || []

    if (trackedRows.length === 0) {
      const backfilled = await backfillTrackedCharactersFromLogs(env.DB)
      if (backfilled > 0) {
        const res = await env.DB.prepare(
          'SELECT * FROM tracked_characters ORDER BY last_seen_at DESC',
        ).all()
        trackedRows = res.results || []
      }
    }

    const trackedList = trackedRows.map((row) => parseTrackedProfileRow(row, iconMap))

    // Si algún ítem equipado aún no tiene ícono en caché D1, resolver un lote en segundo plano
    if (blizzardConfigured) {
      const missingIconIds = []
      for (const t of trackedList) {
        for (const it of Object.values(t.equipment_compact || {})) {
          if (it?.id && !it.icon) missingIconIds.push(it.id)
        }
      }
      if (missingIconIds.length > 0) {
        ctx.waitUntil(
          resolveMissingItemIcons(env, missingIconIds, 24).catch((err) => {
            console.error(JSON.stringify({ event: 'bg_item_icons_error', error: String(err) }))
          }),
        )
      }
    }
    const charsByUser = new Map()
    const userByCharKey = new Map()
    const userByMainKey = new Map()

    for (const u of userRows || []) {
      charsByUser.set(u.id, [])
      const mainKey = normalizeCharacterKey(u.main_character_name)
      if (mainKey && !userByMainKey.has(mainKey)) {
        userByMainKey.set(mainKey, u.id)
      }
    }

    for (const c of charRows || []) {
      if (charsByUser.has(c.user_id)) {
        charsByUser.get(c.user_id).push(c)
        const key = normalizeCharacterKey(c.name)
        if (key && !userByCharKey.has(key)) {
          userByCharKey.set(key, c.user_id)
        }
      }
    }

    // Asignar cada personaje del Tracker a su Miembro dueño (vínculo explícito -> alter -> personaje principal)
    const trackedByUser = new Map()
    const unlinkedTracked = []

    for (const t of trackedList) {
      let ownerId = ''
      if (t.owner_user_id && charsByUser.has(t.owner_user_id)) {
        ownerId = t.owner_user_id
      } else if (userByCharKey.has(t.name_key)) {
        ownerId = userByCharKey.get(t.name_key)
      } else if (userByMainKey.has(t.name_key)) {
        ownerId = userByMainKey.get(t.name_key)
      }

      if (ownerId) {
        if (!trackedByUser.has(ownerId)) trackedByUser.set(ownerId, [])
        trackedByUser.get(ownerId).push(t)
      } else {
        unlinkedTracked.push(t)
      }
    }

    const members = (userRows || [])
      .map((u) => {
        const userChars = charsByUser.get(u.id) || []
        const userTracked = trackedByUser.get(u.id) || []
        const displayName =
          String(u.main_character_name || '').trim() ||
          userChars[0]?.name ||
          userTracked[0]?.display_name ||
          'Miembro Starbomb'

        // Fusionar libros/alters con su respectivo estado del Tracker
        const trackedByKey = new Map(userTracked.map((t) => [t.name_key, t]))
        const consumedTrackedKeys = new Set()
        const combinedCharacters = []

        for (const c of userChars) {
          const key = normalizeCharacterKey(c.name)
          const matchedTracker = trackedByKey.get(key) || null
          if (matchedTracker) consumedTrackedKeys.add(key)

          combinedCharacters.push({
            key: `book:${c.id}`,
            name: c.name,
            name_key: key,
            race: c.race,
            class_name: c.class_name,
            role: matchedTracker?.role || inferCharacterRole(c.class_name, []),
            spec_name: matchedTracker?.spec_name || '',
            points_split: matchedTracker?.points_split || '',
            guild_rank: matchedTracker?.guild_rank ?? 99,
            title: c.title,
            avatar_url: matchedTracker?.avatar_url || c.avatar_url || '',
            level: matchedTracker?.level || 0,
            professions: matchedTracker?.professions || [],
            equipment: matchedTracker?.equipment_compact || {},
            equipment_summary: matchedTracker?.equipment_summary || summarizeEquipment({}),
            stats: matchedTracker?.stats || null,
            recent_events: matchedTracker?.recent_events || [],
            last_seen_at: matchedTracker?.last_seen_at || c.updated_at,
            claimed: Boolean(matchedTracker?.owner_user_id === u.id),
            book: {
              id: c.id,
              book_title: c.book_title,
              book_skin: c.book_skin,
              chapter_count: Number(c.chapter_count || 0),
            },
          })
        }

        // Personajes sincronizados (Blizzard / Tracker) vinculados a este miembro que todavía no tienen Grimorio
        for (const t of userTracked) {
          if (consumedTrackedKeys.has(t.name_key)) continue
          combinedCharacters.push({
            key: `tracked:${t.name_key}`,
            name: t.display_name,
            name_key: t.name_key,
            race: t.race || '',
            class_name: t.class_name || '',
            role: t.role || inferCharacterRole(t.class_name || '', []),
            spec_name: t.spec_name || '',
            points_split: t.points_split || '',
            guild_rank: t.guild_rank,
            title: '',
            avatar_url: t.avatar_url || '',
            level: t.level || 0,
            professions: t.professions || [],
            equipment: t.equipment_compact || {},
            equipment_summary: t.equipment_summary || summarizeEquipment({}),
            stats: t.stats || null,
            recent_events: t.recent_events || [],
            last_seen_at: t.last_seen_at,
            claimed: t.owner_user_id === u.id,
            book: null,
          })
        }

        // Ordenar personajes del miembro: mayor nivel / actividad más reciente primero
        combinedCharacters.sort(
          (a, b) =>
            (b.level || 0) - (a.level || 0) ||
            (b.professions?.length || 0) - (a.professions?.length || 0),
        )

        const highestLevel = combinedCharacters.reduce((m, c) => Math.max(m, c.level || 0), 0)
        const primaryAvatar = combinedCharacters.find((c) => c.avatar_url)?.avatar_url || ''
        const lastSeenAt =
          combinedCharacters
            .map((c) => c.last_seen_at)
            .filter(Boolean)
            .sort()
            .pop() || u.created_at

        // Resumen de profesiones del miembro (mejor nivel por profesión entre sus alters)
        const profSummaryMap = new Map()
        for (const c of combinedCharacters) {
          for (const pr of c.professions || []) {
            const prev = profSummaryMap.get(pr.id)
            if (!prev || pr.skill > prev.skill) {
              profSummaryMap.set(pr.id, pr)
            }
          }
        }

        const achTotals = achievementTotalsByUser.get(u.id) || {
          points: 0,
          unlockedCount: 0,
          featsCount: 0,
        }

        return {
          id: u.id,
          display_name: displayName,
          role: u.role,
          highest_level: highestLevel,
          primary_avatar_url: primaryAvatar,
          character_count: combinedCharacters.length,
          characters: combinedCharacters,
          professions: Array.from(profSummaryMap.values()),
          achievement_points: achTotals.points,
          achievement_count: achTotals.unlockedCount,
          feats_count: achTotals.featsCount,
          last_seen_at: lastSeenAt,
        }
      })
      .filter((m) => m.display_name !== 'Miembro Starbomb' || m.character_count > 0)

    unlinkedTracked.sort(
      (a, b) => (a.guild_rank ?? 99) - (b.guild_rank ?? 99) || (b.level || 0) - (a.level || 0),
    )

    return jsonCached(
      request,
      {
        members,
        unlinkedTracked: unlinkedTracked.map((t) => {
          const {
            equipment: _omitFullEquip,
            talents: _omitFullTalents,
            equipment_compact,
            ...rest
          } = t
          return {
            ...rest,
            equipment: equipment_compact || {},
          }
        }),
        discordConfigured: configured,
        blizzardConfigured,
        guildSyncSource: guildSourceRow?.value || 'Blizzard API · WoW Forever EU-RP',
        channelName: channelNameRow?.value || env.DISCORD_CHANNEL_NAME || '#cronicas-rol',
        lastSync: lastGuildSync || lastDiscordSyncRow?.value || null,
      },
      { maxAge: 120, swr: 300 },
    )
  }

  // ---------- RECETAS APRENDIDAS POR PROFESIÓN DE UN PERSONAJE (WOW FOREVER) ----------
  const charRecipesMatch = path.match(/^\/api\/characters\/([^/]+)\/recipes$/)
  if (charRecipesMatch && method === 'GET') {
    const rawParam = decodeURIComponent(charRecipesMatch[1])
    const nameKey = normalizeCharacterKey(rawParam)
    const profFilter = String(url.searchParams.get('profession') || '').trim().toLowerCase()
    if (!nameKey) return json({ error: 'Personaje inválido.' }, 400)

    const trackedRow = await env.DB.prepare('SELECT * FROM tracked_characters WHERE name_key = ?')
      .bind(nameKey)
      .first()
    if (!trackedRow) return json({ error: 'Personaje no encontrado en el roster.' }, 404)

    let profObj
    try {
      profObj = JSON.parse(trackedRow.professions_json || '{}') || {}
    } catch {
      profObj = {}
    }

    const targetProfEntry = profFilter ? profObj[profFilter] : Object.values(profObj)[0]
    const needsLiveFetch =
      !targetProfEntry ||
      !Array.isArray(targetProfEntry.recipes) ||
      targetProfEntry.recipes.length === 0

    if (needsLiveFetch && isBlizzardConfigured(env)) {
      const slug =
        trackedRow.blizzard_slug ||
        normalizeCharacterKey(trackedRow.display_name || nameKey).replace(/\s+/g, '-')
      const liveProfMap = await fetchCharacterProfessionsRecipes(env, slug).catch(() => null)
      if (liveProfMap && Object.keys(liveProfMap).length > 0) {
        const merged = { ...profObj }
        for (const [k, v] of Object.entries(liveProfMap)) {
          merged[k] = { ...(merged[k] || {}), ...v }
        }
        profObj = merged
        await env.DB.prepare(
          'UPDATE tracked_characters SET professions_json = ?, updated_at = ? WHERE name_key = ?',
        )
          .bind(JSON.stringify(profObj), new Date().toISOString(), trackedRow.name_key)
          .run()
          .catch(() => {})
      }
    }

    const chosen = profFilter ? profObj[profFilter] : Object.values(profObj)[0]
    if (!chosen) {
      return json({
        character: trackedRow.display_name,
        profession: profFilter,
        recipes: [],
        total: 0,
      })
    }

    const resolvedRecipes = await resolveRecipeCatalogEs(env, env.DB, chosen.recipes || [])
    return jsonCached(
      request,
      {
        character: trackedRow.display_name,
        name_key: trackedRow.name_key,
        profession: {
          id: chosen.id,
          name: chosen.name,
          skill: chosen.skill,
          maxSkill: chosen.maxSkill,
        },
        recipes: resolvedRecipes,
        total: resolvedRecipes.length,
      },
      { maxAge: 300, swr: 900 },
    )
  }

  // ---------- BUSCADOR: ¿QUIÉN TIENE ESTA RECETA APRENDIDA EN STARBOMB? ----------
  if (path === '/api/crafters' && method === 'GET') {
    const rawQ = String(url.searchParams.get('q') || '').trim()
    const itemIdParam = Math.max(0, Math.floor(Number(url.searchParams.get('item_id')) || 0))
    const qNorm = normalizeCharacterKey(rawQ)
    if (!qNorm && !itemIdParam) {
      return json({ crafters: [] })
    }

    const [trackedRes, catalogRes] = await Promise.all([
      env.DB.prepare(
        'SELECT name_key, display_name, class_name, avatar_url, professions_json FROM tracked_characters',
      )
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare('SELECT recipe_id, name_es, crafted_item_id FROM recipe_catalog')
        .all()
        .catch(() => ({ results: [] })),
    ])

    const catalogById = new Map()
    for (const c of catalogRes.results || []) {
      catalogById.set(Number(c.recipe_id), {
        name_es: c.name_es || '',
        crafted_item_id: Number(c.crafted_item_id || 0),
      })
    }

    const matches = []
    const seenChar = new Set()

    for (const row of trackedRes.results || []) {
      let profObj
      try {
        profObj = JSON.parse(row.professions_json || '{}') || {}
      } catch {
        continue
      }
      for (const prof of Object.values(profObj)) {
        if (!Array.isArray(prof?.recipes) || prof.recipes.length === 0) continue
        for (const rec of prof.recipes) {
          const rid = Number(rec?.id || 0)
          const cat = catalogById.get(rid)
          const nameEs = cat?.name_es || ''
          const nameEn = String(rec?.name || '')
          const craftedItemId = cat?.crafted_item_id || 0

          const byItemId = itemIdParam > 0 && craftedItemId === itemIdParam
          const byText =
            qNorm.length >= 2 &&
            (normalizeCharacterKey(nameEs).includes(qNorm) ||
              normalizeCharacterKey(nameEn).includes(qNorm))

          if (byItemId || byText) {
            const dedupeKey = `${row.name_key}:${prof.id}`
            if (seenChar.has(dedupeKey)) continue
            seenChar.add(dedupeKey)
            matches.push({
              name: row.display_name,
              name_key: row.name_key,
              class_name: row.class_name || '',
              avatar_url: proxyBlizzardImageUrl(row.avatar_url || ''),
              profession_id: prof.id,
              profession_name: prof.name,
              recipe_id: rid,
              recipe_name: nameEs || nameEn,
              crafted_item_id: craftedItemId,
            })
            break
          }
        }
      }
    }

    return json({ crafters: matches.slice(0, 15) }, 200, { 'Cache-Control': 'no-store' })
  }

  // ---------- CATÁLOGO REAL DE FABRICACIONES APRENDIDAS POR MIEMBROS DE STARBOMB ----------
  if (path === '/api/guild-recipes' && method === 'GET') {
    const [trackedRes, catalogRes] = await Promise.all([
      env.DB.prepare(
        'SELECT name_key, display_name, class_name, avatar_url, professions_json FROM tracked_characters',
      )
        .all()
        .catch(() => ({ results: [] })),
      env.DB.prepare('SELECT recipe_id, name_es, crafted_item_id FROM recipe_catalog')
        .all()
        .catch(() => ({ results: [] })),
    ])

    const catalogById = new Map()
    for (const c of catalogRes.results || []) {
      catalogById.set(Number(c.recipe_id), {
        name_es: c.name_es || '',
        crafted_item_id: Number(c.crafted_item_id || 0),
      })
    }

    const byRecipeKey = new Map()
    for (const row of trackedRes.results || []) {
      let profObj
      try {
        profObj = JSON.parse(row.professions_json || '{}') || {}
      } catch {
        continue
      }
      for (const [profKey, prof] of Object.entries(profObj)) {
        if (!Array.isArray(prof?.recipes) || prof.recipes.length === 0) continue
        const profId = String(prof.id || profKey || '').toLowerCase()
        const profName = String(prof.name || profId)
        for (const rec of prof.recipes) {
          const rid = Number(rec?.id || 0)
          const cat = catalogById.get(rid)
          const name = String(cat?.name_es || rec?.name || '').trim()
          if (!name) continue
          const craftedItemId = Number(cat?.crafted_item_id || 0)
          const key = rid > 0 ? `id:${rid}` : `name:${profId}:${normalizeCharacterKey(name)}`

          if (!byRecipeKey.has(key)) {
            byRecipeKey.set(key, {
              recipe_id: rid,
              item_id: craftedItemId,
              name,
              profession_id: profId,
              profession_name: profName,
              crafters: [],
              _seen: new Set(),
            })
          }
          const bucket = byRecipeKey.get(key)
          if (!bucket._seen.has(row.name_key)) {
            bucket._seen.add(row.name_key)
            bucket.crafters.push({
              name: row.display_name,
              name_key: row.name_key,
              class_name: row.class_name || '',
              profession_id: profId,
              profession_name: profName,
              recipe_name: name,
            })
          }
        }
      }
    }

    const recipes = Array.from(byRecipeKey.values())
      .map(({ _seen, ...rest }) => {
        void _seen
        return rest
      })
      .sort((a, b) => b.crafters.length - a.crafters.length || a.name.localeCompare(b.name, 'es'))

    return jsonCached(request, { recipes }, { maxAge: 120, swr: 600 })
  }

  // ---------- FICHA UNIFICADA DE PERSONAJE (ARMERÍA + STATS + PROFESIONES + CRÓNICAS + LIBRO) ----------
  const charSheetMatch = path.match(/^\/api\/characters\/([^/]+)$/)
  if (charSheetMatch && method === 'GET') {
    const rawParam = decodeURIComponent(charSheetMatch[1])
    const nameKey = normalizeCharacterKey(rawParam)
    if (!nameKey) return json({ error: 'Personaje inválido.' }, 400)

    const trackedRow = await env.DB.prepare('SELECT * FROM tracked_characters WHERE name_key = ?')
      .bind(nameKey)
      .first()
    const tracked = trackedRow ? parseTrackedProfileRow(trackedRow) : null

    // Buscar si tiene Grimorio / Libro en la Biblioteca
    const { results: allBooks } = await env.DB.prepare(
      `SELECT c.id, c.user_id, c.name, c.title, c.race, c.class_name, c.avatar_url,
              c.book_title, c.book_skin, c.summary, c.updated_at
       FROM characters c`,
    ).all()
    const matchedBook =
      (allBooks || []).find((b) => normalizeCharacterKey(b.name) === nameKey) || null

    if (!tracked && !matchedBook) {
      return json({ error: 'No encontramos la ficha de este personaje en Starbomb.' }, 404)
    }

    const displayName = tracked?.display_name || matchedBook?.name || rawParam

    // Buscar dueño (sin exponer email ni datos privados)
    let owner = null
    const ownerUserId = tracked?.owner_user_id || matchedBook?.user_id || ''
    if (ownerUserId) {
      const uRow = await env.DB.prepare(
        'SELECT id, main_character_name, role FROM users WHERE id = ?',
      )
        .bind(ownerUserId)
        .first()
      if (uRow) {
        owner = {
          id: uRow.id,
          display_name: uRow.main_character_name || displayName,
          role: uRow.role,
        }
      }
    }

    // Capítulos publicados si tiene Grimorio
    let bookPayload = null
    if (matchedBook) {
      const { results: chapRows } = await env.DB.prepare(
        `SELECT id, chapter_order, title, created_at
         FROM book_chapters
         WHERE character_id = ? AND published = 1
         ORDER BY chapter_order ASC, created_at ASC`,
      )
        .bind(matchedBook.id)
        .all()
      bookPayload = {
        id: matchedBook.id,
        title: matchedBook.title || '',
        book_title: matchedBook.book_title,
        book_skin: matchedBook.book_skin,
        summary: matchedBook.summary || '',
        chapter_count: (chapRows || []).length,
        chapters: chapRows || [],
      }
    }

    // Crónicas del personaje
    const { results: logRows } = await env.DB.prepare(
      `SELECT * FROM discord_logs
       WHERE LOWER(character_tag) = LOWER(?) OR LOWER(author_name) = LOWER(?)
       ORDER BY posted_at DESC
       LIMIT 30`,
    )
      .bind(displayName, displayName)
      .all()

    const chronicles = (logRows || []).map((row) => ({
      ...row,
      author_avatar: proxyBlizzardImageUrl(row.author_avatar || ''),
      attachments: (() => {
        try {
          return JSON.parse(row.attachments_json || '[]')
        } catch {
          return []
        }
      })(),
    }))

    // Detalle en vivo desde Blizzard (equipamiento completo + stats + talentos + render 3D cuerpo completo)
    let equipment = tracked?.equipment || {}
    let stats = tracked?.stats || null
    let talents = tracked?.talents || null
    let professions = tracked?.professions || []
    let professionsMapForDb = null
    const charClassName = tracked?.class_name || matchedBook?.class_name || ''
    let role = tracked?.role || inferCharacterRole(charClassName, [])
    let avatarUrl = tracked?.avatar_url || matchedBook?.avatar_url || ''
    let mainRenderUrl = avatarUrl ? avatarUrl.replace(/-avatar(?:-sd)?\.jpg$/i, '-main-raw.png') : ''
    let liveSynced = false

    const slug =
      tracked?.blizzard_slug ||
      displayName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, '-')

    let blizzardProfileHidden = false
    if (slug && isBlizzardConfigured(env)) {
      const live = await fetchBlizzardCharacterLiveDetail(env, slug, charClassName)
      if (live) {
        blizzardProfileHidden = Boolean(live.profileHidden)
        liveSynced = !blizzardProfileHidden
        const hasNewEquip = Boolean(live.equipment && Object.keys(live.equipment).length > 0)
        const hasNewTalents = Boolean(live.talents)
        const hasNewProfs = Boolean(live.professions && Object.keys(live.professions).length > 0)
        if (hasNewEquip) equipment = live.equipment
        if (live.stats) stats = live.stats
        if (hasNewTalents) {
          talents = live.talents
          role = live.talents.role || role
        }
        if (hasNewProfs) {
          professionsMapForDb = live.professions
          professions = Object.values(live.professions).sort((a, b) => (b.skill || 0) - (a.skill || 0))
        }
        if (live.avatarUrl) avatarUrl = live.avatarUrl
        if (live.mainRenderUrl) mainRenderUrl = live.mainRenderUrl
        if (tracked && (hasNewEquip || live.stats || hasNewTalents || hasNewProfs || live.avatarUrl)) {
          ctx.waitUntil(
            env.DB.prepare(
              `UPDATE tracked_characters
               SET equipment_json = ?,
                   stats_json = ?,
                   talents_json = ?,
                   role = ?,
                   professions_json = COALESCE(?, professions_json),
                   avatar_url = CASE WHEN ? != '' THEN ? ELSE avatar_url END,
                   updated_at = ?
               WHERE name_key = ?`,
            )
              .bind(
                JSON.stringify(equipment),
                JSON.stringify(stats || {}),
                JSON.stringify(talents || {}),
                role || '',
                professionsMapForDb ? JSON.stringify(professionsMapForDb) : null,
                live.avatarUrl || '',
                live.avatarUrl || '',
                new Date().toISOString(),
                nameKey,
              )
              .run()
              .catch(() => {}),
          )
        }
      }
    }

    // Resolver íconos oficiales de Blizzard para todas las piezas equipadas (caché permanente en D1)
    const equippedIds = Object.values(equipment || {})
      .map((it) => Number(it?.id || 0))
      .filter((n) => n > 0)
    const iconMap = await resolveMissingItemIcons(env, equippedIds, 18)
    const equipmentWithIcons = attachEquipmentIcons(equipment, iconMap)

    // Logros de la cuenta (si está vinculado) o vista previa del personaje
    let achievementsPayload = null
    if (owner?.id) {
      const guildAch = await syncAndLoadGuildAchievements(env.DB, { publishChronicles: false })
      const memberAch = guildAch.members.find((m) => m.id === owner.id)
      if (memberAch) {
        const unlockedList = Object.entries(memberAch.unlocked || {})
          .map(([id, rec]) => {
            const def = ACHIEVEMENTS_BY_ID[id]
            if (!def) return null
            return {
              id,
              title: def.title,
              description: def.description,
              icon: def.icon,
              points: def.points || 0,
              manual: Boolean(def.manual),
              unlocked_at: rec.unlocked_at || null,
              character_name: rec.character_name || '',
            }
          })
          .filter(Boolean)
          .sort((a, b) => Number(b.manual) - Number(a.manual) || b.points - a.points)

        achievementsPayload = {
          isAccount: true,
          ownerId: owner.id,
          points: memberAch.points,
          totalPointsPossible: guildAch.summary.totalPointsPossible,
          unlockedCount: memberAch.unlocked_count,
          standardCount: guildAch.summary.standardCount,
          featsCount: memberAch.feats_count,
          unlockedList,
        }
      }
    }
    if (!achievementsPayload) {
      achievementsPayload = buildCharacterPreviewAchievements({
        display_name: displayName,
        level: tracked?.level || 0,
        professions,
        equipment: equipmentWithIcons,
      })
    }

    return jsonCached(
      request,
      {
        character: {
          name_key: nameKey,
          display_name: displayName,
          level: tracked?.level || 0,
          race: tracked?.race || matchedBook?.race || '',
          class_name: charClassName,
          role,
          spec_name: talents?.primarySpec || tracked?.spec_name || '',
          points_split: talents?.pointsSplit || tracked?.points_split || '',
          guild_rank: tracked?.guild_rank ?? 99,
          title: matchedBook?.title || '',
          avatar_url: proxyBlizzardImageUrl(avatarUrl),
          main_render_url: proxyBlizzardImageUrl(mainRenderUrl),
          blizzard_slug: slug,
          professions,
          equipment: equipmentWithIcons,
          equipment_summary: summarizeEquipment(equipmentWithIcons, iconMap),
          stats,
          talents,
          last_seen_at: tracked?.last_seen_at || matchedBook?.updated_at || null,
          owner,
          live_synced: liveSynced,
          blizzard_profile_hidden: blizzardProfileHidden,
        },
        book: bookPayload,
        chronicles,
        achievements: achievementsPayload,
        blizzardConfigured: isBlizzardConfigured(env),
      },
      { maxAge: 180, swr: 600 },
    )
  }

  if (path === '/api/members/sync' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json(
        { error: 'Solo los administradores pueden sincronizar el roster desde Blizzard.' },
        403,
      )
    }
    try {
      const result = await syncBlizzardGuildRoster(env)
      await syncAndLoadGuildAchievements(env.DB, { publishChronicles: true }).catch(() => {})
      return json(result)
    } catch (err) {
      console.error(JSON.stringify({ event: 'blizzard_guild_manual_sync_failed', error: String(err) }))
      return json(
        { error: err.message || 'No se pudo sincronizar la hermandad con Blizzard API.' },
        502,
      )
    }
  }

  // ---------- LOGROS POR CUENTA (AUTOMÁTICOS + PROEZAS DE FUERZA) ----------
  if (path === '/api/achievements' && method === 'GET') {
    const data = await syncAndLoadGuildAchievements(env.DB, { publishChronicles: false })
    if (Array.isArray(data?.members)) {
      data.members = data.members.map((m) => ({
        ...m,
        primary_avatar_url: proxyBlizzardImageUrl(m.primary_avatar_url || ''),
      }))
    }
    return jsonCached(request, data, { maxAge: 120, swr: 300 })
  }

  if (path === '/api/achievements/grant' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los Oficiales pueden otorgar Proezas de Fuerza.' }, 403)
    }
    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const targetUserId = String(body.user_id || '').trim()
    const achievementId = String(body.achievement_id || '').trim()
    const note = String(body.note || '').trim().slice(0, 220)
    const def = ACHIEVEMENTS_BY_ID[achievementId]

    if (!targetUserId || !def || !def.manual) {
      return json({ error: 'Seleccioná un miembro válido y una Proeza de Fuerza manual.' }, 400)
    }

    const targetUser = await env.DB.prepare(
      "SELECT id, main_character_name FROM users WHERE id = ? AND role IN ('member', 'admin')",
    )
      .bind(targetUserId)
      .first()
    if (!targetUser) return json({ error: 'Miembro no encontrado.' }, 404)

    const nowIso = new Date().toISOString()
    const grantor = user.main_character_name || 'Oficial Starbomb'
    const charName = targetUser.main_character_name || 'Miembro Starbomb'

    await env.DB.prepare(
      `INSERT INTO user_achievements (user_id, achievement_id, unlocked_at, character_name, granted_by, note)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(user_id, achievement_id) DO UPDATE SET
         granted_by = excluded.granted_by,
         note = excluded.note,
         unlocked_at = excluded.unlocked_at`,
    )
      .bind(targetUserId, achievementId, nowIso, charName, grantor, note)
      .run()

    if (body.announce !== false) {
      const logContent = note
        ? `¡Recibió la Proeza de Fuerza «${def.title}» otorgada por ${grantor}!\n${note}`
        : `¡Recibió la Proeza de Fuerza «${def.title}» otorgada por ${grantor}!\n${def.description}`
      await env.DB.prepare(
        `INSERT OR IGNORE INTO discord_logs
         (id, author_name, author_avatar, character_tag, category, content, attachments_json, channel_name, posted_at)
         VALUES (?, 'Proezas · Starbomb', '', ?, 'taberna', ?, '[]', 'WoW Forever · EU-RP', ?)`,
      )
        .bind(`feat-${targetUserId.slice(0, 8)}-${achievementId}-${Date.now().toString(36)}`, charName, logContent, nowIso)
        .run()
    }

    return json({ ok: true, user_id: targetUserId, achievement_id: achievementId })
  }

  if (path === '/api/achievements/grant' && method === 'DELETE') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los Oficiales pueden revocar Proezas de Fuerza.' }, 403)
    }
    const body = await readJson(request)
    const targetUserId = String(body?.user_id || url.searchParams.get('user_id') || '').trim()
    const achievementId = String(body?.achievement_id || url.searchParams.get('achievement_id') || '').trim()
    const def = ACHIEVEMENTS_BY_ID[achievementId]
    if (!targetUserId || !def || !def.manual) {
      return json({ error: 'Solo se pueden revocar Proezas de Fuerza manuales.' }, 400)
    }
    await env.DB.prepare('DELETE FROM user_achievements WHERE user_id = ? AND achievement_id = ?')
      .bind(targetUserId, achievementId)
      .run()
    return json({ ok: true })
  }

  const claimMatch = path.match(/^\/api\/profiles\/([^/]+)\/claim$/)
  if (claimMatch && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para vincular un personaje.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        { error: 'Solo los miembros habilitados de Starbomb pueden vincular personajes.' },
        403,
      )
    }

    const nameKey = normalizeCharacterKey(decodeURIComponent(claimMatch[1]))
    const existing = await env.DB.prepare('SELECT * FROM tracked_characters WHERE name_key = ?')
      .bind(nameKey)
      .first()
    if (!existing) return json({ error: 'Personaje del Tracker no encontrado.' }, 404)

    if (existing.owner_user_id && existing.owner_user_id !== user.id && user.role !== 'admin') {
      return json(
        { error: 'Este personaje ya está vinculado a otro miembro. Pedile a un Oficial si hubo un error.' },
        409,
      )
    }

    const body = (await readJson(request)) || {}
    const targetUserId =
      user.role === 'admin' && typeof body.user_id === 'string' && body.user_id.trim()
        ? body.user_id.trim()
        : user.id

    await env.DB.prepare('UPDATE tracked_characters SET owner_user_id = ? WHERE name_key = ?')
      .bind(targetUserId, nameKey)
      .run()

    return json({ ok: true, name_key: nameKey, owner_user_id: targetUserId })
  }

  if (claimMatch && method === 'DELETE') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)
    const nameKey = normalizeCharacterKey(decodeURIComponent(claimMatch[1]))
    const existing = await env.DB.prepare('SELECT * FROM tracked_characters WHERE name_key = ?')
      .bind(nameKey)
      .first()
    if (!existing) return json({ error: 'Personaje del Tracker no encontrado.' }, 404)

    if (existing.owner_user_id !== user.id && user.role !== 'admin') {
      return json({ error: 'No tenés permiso para desvincular este personaje.' }, 403)
    }

    await env.DB.prepare("UPDATE tracked_characters SET owner_user_id = '' WHERE name_key = ?")
      .bind(nameKey)
      .run()

    return json({ ok: true })
  }

  // ---------- GALERÍA DE LA HERMANDAD (IMÁGENES Y CALABOZOS · MIEMBROS Y OFICIALES) ----------
  function parseClearTime(raw) {
    const clean = String(raw || '').trim()
    if (!clean) return null
    const parts = clean.split(':').map((p) => p.trim())
    if (parts.some((p) => !/^\d+$/.test(p))) return null
    let totalSeconds
    if (parts.length === 1) {
      totalSeconds = Number(parts[0]) * 60
    } else if (parts.length === 2) {
      const m = Number(parts[0])
      const s = Number(parts[1])
      if (s >= 60) return null
      totalSeconds = m * 60 + s
    } else if (parts.length === 3) {
      const h = Number(parts[0])
      const m = Number(parts[1])
      const s = Number(parts[2])
      if (m >= 60 || s >= 60) return null
      totalSeconds = h * 3600 + m * 60 + s
    } else {
      return null
    }
    if (!Number.isFinite(totalSeconds) || totalSeconds <= 0 || totalSeconds > 86400) return null
    const h = Math.floor(totalSeconds / 3600)
    const m = Math.floor((totalSeconds % 3600) / 60)
    const s = totalSeconds % 60
    const label =
      h > 0
        ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
        : `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    return { seconds: totalSeconds, label }
  }

  if (path === '/api/dungeons/ranking' && method === 'GET') {
    const { results } = await env.DB.prepare(
      `SELECT id, title, description, image_url, photographer, event_date, uploaded_by,
              dungeon_id, dungeon_name, clear_time_seconds, clear_time_label, party_members_text, created_at
       FROM gallery_items
       WHERE entry_type = 'dungeon' AND clear_time_seconds > 0 AND dungeon_name != ''
       ORDER BY clear_time_seconds ASC, created_at ASC`,
    )
      .all()
      .catch(() => ({ results: [] }))

    const byDungeon = new Map()
    for (const row of results || []) {
      const dKey = row.dungeon_id || normalizeCharacterKey(row.dungeon_name)
      if (!byDungeon.has(dKey)) {
        byDungeon.set(dKey, {
          dungeon_id: row.dungeon_id || dKey,
          dungeon_name: row.dungeon_name,
          best_time_seconds: row.clear_time_seconds,
          best_time_label: row.clear_time_label,
          runs: [],
        })
      }
      byDungeon.get(dKey).runs.push({
        id: row.id,
        title: row.title,
        description: row.description || '',
        image_url: row.image_url,
        photographer: row.photographer || '',
        event_date: row.event_date || '',
        clear_time_seconds: Number(row.clear_time_seconds || 0),
        clear_time_label: row.clear_time_label || '',
        party_members_text: row.party_members_text || '',
        created_at: row.created_at,
      })
    }

    const rankings = Array.from(byDungeon.values()).sort(
      (a, b) => b.runs.length - a.runs.length || a.dungeon_name.localeCompare(b.dungeon_name, 'es'),
    )

    return jsonCached(request, { rankings }, { maxAge: 60, swr: 300 })
  }

  if (path === '/api/gallery' && method === 'GET') {
    const album = (url.searchParams.get('album') || '').trim()
    const entryType = (url.searchParams.get('type') || '').trim()
    const { results } = await env.DB.prepare(
      'SELECT * FROM gallery_items ORDER BY event_date DESC, created_at DESC',
    ).all()
    const items = results || []
    const albums = [...new Set(items.map((i) => i.album_name))].sort()
    let filtered = album && album !== 'all' ? items.filter((i) => i.album_name === album) : items
    if (entryType === 'image' || entryType === 'dungeon') {
      filtered = filtered.filter((i) => (i.entry_type || 'image') === entryType)
    }
    return jsonCached(request, { items: filtered, albums }, { maxAge: 120, swr: 600 })
  }

  if (path === '/api/gallery' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para publicar en la Galería.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        { error: 'Solo los miembros habilitados de Starbomb pueden publicar en la Galería.' },
        403,
      )
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const entryType = body.entry_type === 'dungeon' ? 'dungeon' : 'image'
    const imageUrl = sanitizeUrl(body.image_url)
    if (!imageUrl) {
      return json({ error: 'Subí una imagen válida antes de publicar.' }, 400)
    }

    let dungeonId = ''
    let dungeonName = ''
    let clearTimeSeconds = 0
    let clearTimeLabel = ''
    let partyMembersText = ''
    let title = String(body.title || '').trim()
    let albumName = String(body.album_name || '').trim()

    if (entryType === 'dungeon') {
      dungeonId = String(body.dungeon_id || '').trim().slice(0, 60)
      dungeonName = String(body.dungeon_name || '').trim().slice(0, 90)
      if (!dungeonName) {
        return json({ error: 'Seleccioná el calabozo / mazmorra.' }, 400)
      }
      const parsedTime = parseClearTime(body.clear_time)
      if (!parsedTime) {
        return json(
          { error: 'Ingresá un tiempo válido en formato MM:SS o HH:MM:SS (ej: 28:45).' },
          400,
        )
      }
      clearTimeSeconds = parsedTime.seconds
      clearTimeLabel = parsedTime.label
      partyMembersText = String(body.party_members_text || '').trim().slice(0, 300)
      if (!partyMembersText) {
        return json(
          { error: 'Indicá los miembros del equipo usando @ (ej: @Yolucho Portuano).' },
          400,
        )
      }
      if (title.length < 2) {
        title = `${dungeonName} · ${clearTimeLabel}`
      }
      if (!albumName) {
        albumName = 'Calabozos'
      }
    } else {
      if (title.length < 2) {
        return json({ error: 'Ingresá un título para la imagen.' }, 400)
      }
      if (!albumName) {
        albumName = 'Campaña'
      }
    }

    const id = `gal-${crypto.randomUUID()}`
    await env.DB.prepare(
      `INSERT INTO gallery_items
       (id, album_name, title, description, image_url, photographer, event_date, uploaded_by,
        entry_type, dungeon_id, dungeon_name, clear_time_seconds, clear_time_label, party_members_text)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        albumName.slice(0, 60),
        title.slice(0, 100),
        String(body.description || '').trim().slice(0, 400),
        imageUrl,
        String(body.photographer || user.main_character_name || user.username || 'Miembro Starbomb')
          .trim()
          .slice(0, 60),
        String(body.event_date || new Date().toISOString().slice(0, 10)).slice(0, 20),
        user.id,
        entryType,
        dungeonId,
        dungeonName,
        clearTimeSeconds,
        clearTimeLabel,
        partyMembersText,
      )
      .run()

    const created = await env.DB.prepare('SELECT * FROM gallery_items WHERE id = ?').bind(id).first()
    return json({ item: created }, 201)
  }

  const galleryMatch = path.match(/^\/api\/gallery\/([^/]+)$/)
  if (galleryMatch && method === 'DELETE') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)
    const id = decodeURIComponent(galleryMatch[1])
    const existing = await env.DB.prepare('SELECT uploaded_by FROM gallery_items WHERE id = ?')
      .bind(id)
      .first()
    if (!existing) return json({ error: 'Publicación no encontrada.' }, 404)
    if (user.role !== 'admin' && existing.uploaded_by !== user.id) {
      return json({ error: 'Solo el autor o un Oficial puede eliminar esta publicación.' }, 403)
    }
    await env.DB.prepare('DELETE FROM gallery_items WHERE id = ?').bind(id).run()
    return json({ ok: true })
  }

  // ---------- ADDONS RECOMENDADOS (CURSEFORGE + REVISIÓN PENDING) ----------
  if (path === '/api/addons' && method === 'GET') {
    const user = await getAuthUser(request, env.DB)
    const { results: approved } = await env.DB.prepare(
      "SELECT * FROM addons WHERE status = 'approved' ORDER BY sort_order ASC, name ASC",
    ).all()

    let pendingAddons = []
    if (user?.role === 'admin') {
      const { results: allPending } = await env.DB.prepare(
        "SELECT * FROM addons WHERE status = 'pending' ORDER BY created_at DESC",
      ).all()
      pendingAddons = allPending || []
    } else if (user?.role === 'member') {
      const { results: ownPending } = await env.DB.prepare(
        "SELECT * FROM addons WHERE status = 'pending' AND submitted_by = ? ORDER BY created_at DESC",
      )
        .bind(user.id)
        .all()
      pendingAddons = ownPending || []
    }

    return jsonCached(
      request,
      { addons: approved || [], pendingAddons },
      { maxAge: 180, swr: 900, isPrivate: true },
    )
  }

  if (path === '/api/addons' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para sugerir o agregar Addons.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        { error: 'Solo los miembros habilitados de Starbomb pueden sugerir Addons.' },
        403,
      )
    }
    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const name = String(body.name || '').trim()
    const description = String(body.description || '').trim()
    const curseforgeUrl = String(body.curseforge_url || '').trim()

    if (name.length < 2 || description.length < 5 || !isValidCurseForgeUrl(curseforgeUrl)) {
      return json({ error: 'Completá nombre, descripción y link válido a CurseForge.' }, 400)
    }

    const priority = VALID_PRIORITIES.has(body.priority) ? body.priority : 'recomendado'
    const id = `addon-${crypto.randomUUID()}`
    const manualIcon = sanitizeUrl(body.icon_url)
    const iconUrl = manualIcon || (await fetchCurseForgeIcon(curseforgeUrl))
    const status = user.role === 'admin' ? 'approved' : 'pending'
    const submittedByName =
      user.main_character_name || (user.role === 'admin' ? 'Oficial Starbomb' : 'Miembro Starbomb')

    await env.DB.prepare(
      `INSERT INTO addons
       (id, name, category, priority, description, curseforge_url, icon_url, sort_order, status, submitted_by, submitted_by_name)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(
        id,
        name.slice(0, 80),
        String(body.category || 'Mapas y Navegación').trim().slice(0, 40),
        priority,
        description.slice(0, 320),
        curseforgeUrl,
        iconUrl,
        Number.parseInt(body.sort_order || '20', 10) || 20,
        status,
        user.id,
        submittedByName.slice(0, 60),
      )
      .run()

    const created = await env.DB.prepare('SELECT * FROM addons WHERE id = ?').bind(id).first()
    return json({ addon: created, pending: status === 'pending' }, 201)
  }

  const addonMatch = path.match(/^\/api\/addons\/([^/]+)$/)
  if (addonMatch && method === 'PATCH') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json(
        { error: 'Solo los administradores pueden revisar, recategorizar o aprobar Addons.' },
        403,
      )
    }
    const id = decodeURIComponent(addonMatch[1])
    const existing = await env.DB.prepare('SELECT * FROM addons WHERE id = ?').bind(id).first()
    if (!existing) return json({ error: 'Addon no encontrado.' }, 404)

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    const nextName =
      body.name !== undefined ? String(body.name).trim().slice(0, 80) || existing.name : existing.name
    const nextCategory =
      body.category !== undefined
        ? String(body.category).trim().slice(0, 40) || existing.category
        : existing.category
    const nextPriority =
      body.priority !== undefined && VALID_PRIORITIES.has(body.priority)
        ? body.priority
        : existing.priority
    const nextDescription =
      body.description !== undefined
        ? String(body.description).trim().slice(0, 320) || existing.description
        : existing.description
    const nextUrl =
      body.curseforge_url !== undefined && isValidCurseForgeUrl(body.curseforge_url)
        ? String(body.curseforge_url).trim()
        : existing.curseforge_url
    const nextStatus =
      body.status === 'approved' || body.status === 'pending' ? body.status : existing.status
    const nextSortOrder =
      body.sort_order !== undefined
        ? Number.parseInt(String(body.sort_order), 10) || existing.sort_order
        : existing.sort_order

    let nextIcon = existing.icon_url
    if (body.icon_url !== undefined) {
      const manual = sanitizeUrl(body.icon_url)
      nextIcon = manual || (await fetchCurseForgeIcon(nextUrl))
    } else if (nextUrl !== existing.curseforge_url && !nextIcon) {
      nextIcon = await fetchCurseForgeIcon(nextUrl)
    }

    await env.DB.prepare(
      `UPDATE addons
       SET name = ?, category = ?, priority = ?, description = ?, curseforge_url = ?, icon_url = ?, sort_order = ?, status = ?
       WHERE id = ?`,
    )
      .bind(
        nextName,
        nextCategory,
        nextPriority,
        nextDescription,
        nextUrl,
        nextIcon,
        nextSortOrder,
        nextStatus,
        id,
      )
      .run()

    const updated = await env.DB.prepare('SELECT * FROM addons WHERE id = ?').bind(id).first()
    return json({ addon: updated })
  }

  if (addonMatch && method === 'DELETE') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)
    const id = decodeURIComponent(addonMatch[1])
    const existing = await env.DB.prepare('SELECT * FROM addons WHERE id = ?').bind(id).first()
    if (!existing) return json({ error: 'Addon no encontrado.' }, 404)

    const isOwnerPending =
      user.role === 'member' && existing.status === 'pending' && existing.submitted_by === user.id
    if (user.role !== 'admin' && !isOwnerPending) {
      return json({ error: 'Solo los administradores pueden eliminar Addons publicados.' }, 403)
    }
    await env.DB.prepare('DELETE FROM addons WHERE id = ?').bind(id).run()
    return json({ ok: true })
  }

  // ---------- GREMIOS DE PRODUCCIÓN (LÍDERES Y MIEMBROS POR PROFESIÓN) ----------
  const VALID_PROFESSION_GUILDS = new Set([
    'alchemy',
    'blacksmithing',
    'tailoring',
    'leatherworking',
    'engineering',
    'enchanting',
    'cooking',
    'firstaid',
  ])

  async function buildProfessionGuildsPayload(db) {
    const [guildRes, trackedRes] = await Promise.all([
      db
        .prepare(
          `SELECT profession_id, character_key, character_name, role, user_id, joined_at
           FROM profession_guild_members
           ORDER BY CASE WHEN role = 'leader' THEN 0 ELSE 1 END, joined_at ASC`,
        )
        .all()
        .catch(() => ({ results: [] })),
      db
        .prepare(
          `SELECT name_key, display_name, class_name, level, avatar_url, professions_json
           FROM tracked_characters`,
        )
        .all()
        .catch(() => ({ results: [] })),
    ])

    const trackedByKey = new Map()
    for (const t of trackedRes.results || []) {
      let profObj
      try {
        profObj = JSON.parse(t.professions_json || '{}') || {}
      } catch {
        profObj = {}
      }
      trackedByKey.set(t.name_key, {
        display_name: t.display_name,
        class_name: t.class_name || '',
        level: Number(t.level || 0),
        avatar_url: proxyBlizzardImageUrl(t.avatar_url || ''),
        professions: profObj,
      })
    }

    const guilds = {}
    for (const pid of VALID_PROFESSION_GUILDS) {
      guilds[pid] = { leaders: [], members: [] }
    }

    for (const row of guildRes.results || []) {
      const bucket = guilds[row.profession_id]
      if (!bucket) continue
      const tracked = trackedByKey.get(row.character_key)
      const profSkill = Number(tracked?.professions?.[row.profession_id]?.skill || 0)
      const entry = {
        character_key: row.character_key,
        name: tracked?.display_name || row.character_name,
        class_name: tracked?.class_name || '',
        level: tracked?.level || 0,
        avatar_url: tracked?.avatar_url || '',
        skill: profSkill,
        role: row.role === 'leader' ? 'leader' : 'member',
        user_id: row.user_id || '',
        joined_at: row.joined_at,
      }
      if (entry.role === 'leader') bucket.leaders.push(entry)
      else bucket.members.push(entry)
    }

    return guilds
  }

  if (path === '/api/professions/guilds' && method === 'GET') {
    const guilds = await buildProfessionGuildsPayload(env.DB)
    return json({ guilds }, 200, { 'Cache-Control': 'no-store' })
  }

  const profGuildLeaderMatch = path.match(/^\/api\/professions\/guilds\/([a-z]+)\/leader$/)
  if (profGuildLeaderMatch && method === 'PUT') {
    const profId = profGuildLeaderMatch[1]
    if (!VALID_PROFESSION_GUILDS.has(profId)) {
      return json({ error: 'Profesión de gremio inválida.' }, 400)
    }
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)
    if (user.role !== 'admin') {
      return json({ error: 'Solo los Oficiales/Admins pueden cambiar al líder del gremio.' }, 403)
    }

    const body = (await readJson(request)) || {}
    const rawName = String(body.character_name || '').trim().slice(0, 60)
    const charKey = normalizeCharacterKey(body.character_key || rawName)
    if (!charKey) {
      return json({ error: 'Seleccioná el personaje que pasará a ser líder del gremio.' }, 400)
    }

    const tracked = await env.DB.prepare(
      'SELECT name_key, display_name, owner_user_id FROM tracked_characters WHERE name_key = ?',
    )
      .bind(charKey)
      .first()
      .catch(() => null)
    const canonicalName = tracked?.display_name || rawName || charKey
    const ownerUserId = tracked?.owner_user_id || ''

    // Degradar al líder anterior a miembro para que siga figurando en el gremio
    await env.DB.prepare(
      `UPDATE profession_guild_members
       SET role = 'member'
       WHERE profession_id = ? AND role = 'leader' AND character_key != ?`,
    )
      .bind(profId, charKey)
      .run()

    await env.DB.prepare(
      `INSERT INTO profession_guild_members
       (profession_id, character_key, character_name, role, user_id, joined_at)
       VALUES (?, ?, ?, 'leader', ?, datetime('now'))
       ON CONFLICT(profession_id, character_key) DO UPDATE SET
         character_name = excluded.character_name,
         role = 'leader',
         user_id = CASE WHEN profession_guild_members.user_id = '' THEN excluded.user_id ELSE profession_guild_members.user_id END`,
    )
      .bind(profId, charKey, canonicalName, ownerUserId)
      .run()

    const guilds = await buildProfessionGuildsPayload(env.DB)
    return json({ ok: true, leader: canonicalName, guilds })
  }

  const profGuildJoinMatch = path.match(/^\/api\/professions\/guilds\/([a-z]+)\/join$/)
  if (profGuildJoinMatch && method === 'POST') {
    const profId = profGuildJoinMatch[1]
    if (!VALID_PROFESSION_GUILDS.has(profId)) {
      return json({ error: 'Profesión de gremio inválida.' }, 400)
    }
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para sumarte a un gremio de profesión.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        { error: 'Tu cuenta todavía no está habilitada como Miembro de Starbomb.' },
        403,
      )
    }

    const body = (await readJson(request)) || {}
    const rawName = String(
      body.character_name || user.main_character_name || user.username || '',
    )
      .trim()
      .slice(0, 60)
    const charKey = normalizeCharacterKey(rawName)
    if (!charKey) {
      return json({ error: 'Indicá el personaje con el que te querés sumar.' }, 400)
    }

    const tracked = await env.DB.prepare(
      'SELECT name_key, display_name FROM tracked_characters WHERE name_key = ?',
    )
      .bind(charKey)
      .first()
    const canonicalName = tracked?.display_name || rawName

    const existing = await env.DB.prepare(
      'SELECT role FROM profession_guild_members WHERE profession_id = ? AND character_key = ?',
    )
      .bind(profId, charKey)
      .first()

    if (existing?.role === 'leader') {
      // No degradar al líder; solo asociar user_id si estaba vacío
      await env.DB.prepare(
        `UPDATE profession_guild_members
         SET user_id = CASE WHEN user_id = '' THEN ? ELSE user_id END
         WHERE profession_id = ? AND character_key = ?`,
      )
        .bind(user.id, profId, charKey)
        .run()
    } else {
      await env.DB.prepare(
        `INSERT INTO profession_guild_members
         (profession_id, character_key, character_name, role, user_id, joined_at)
         VALUES (?, ?, ?, 'member', ?, datetime('now'))
         ON CONFLICT(profession_id, character_key) DO UPDATE SET
           character_name = excluded.character_name,
           user_id = CASE WHEN profession_guild_members.user_id = '' THEN excluded.user_id ELSE profession_guild_members.user_id END`,
      )
        .bind(profId, charKey, canonicalName, user.id)
        .run()
    }

    const guilds = await buildProfessionGuildsPayload(env.DB)
    return json({ ok: true, character_name: canonicalName, guilds })
  }

  if (profGuildJoinMatch && method === 'DELETE') {
    const profId = profGuildJoinMatch[1]
    if (!VALID_PROFESSION_GUILDS.has(profId)) {
      return json({ error: 'Profesión de gremio inválida.' }, 400)
    }
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión.' }, 401)

    const charKeyParam = normalizeCharacterKey(url.searchParams.get('character') || '')
    if (charKeyParam) {
      const existing = await env.DB.prepare(
        'SELECT role, user_id FROM profession_guild_members WHERE profession_id = ? AND character_key = ?',
      )
        .bind(profId, charKeyParam)
        .first()
      if (!existing) return json({ error: 'No figurás en ese gremio.' }, 404)
      if (existing.role === 'leader' && user.role !== 'admin') {
        return json({ error: 'El líder del gremio no puede retirarse desde aquí.' }, 403)
      }
      const isMyMain =
        normalizeCharacterKey(user.main_character_name || '') === charKeyParam
      if (existing.user_id !== user.id && !isMyMain && user.role !== 'admin') {
        return json({ error: 'Solo podés retirar tus propios personajes.' }, 403)
      }
      await env.DB.prepare(
        'DELETE FROM profession_guild_members WHERE profession_id = ? AND character_key = ?',
      )
        .bind(profId, charKeyParam)
        .run()
    } else {
      await env.DB.prepare(
        `DELETE FROM profession_guild_members
         WHERE profession_id = ? AND role = 'member' AND user_id = ?`,
      )
        .bind(profId, user.id)
        .run()
    }

    const guilds = await buildProfessionGuildsPayload(env.DB)
    return json({ ok: true, guilds })
  }

  // ---------- PROFESIONES & PRECIOS SUBASTA (WOW FOREVER EU-RP ALIANZA) ----------
  if (path === '/api/professions/prices' && method === 'GET') {
    const blizzardConfigured = isBlizzardConfigured(env)
    const rulesetLabel = `${(env.BLIZZARD_REGION || 'eu').toUpperCase()}-${(env.BLIZZARD_RULESET || 'rp').toUpperCase()}`

    let rows = []
    try {
      const res = await env.DB.prepare(
        'SELECT item_id, price_copper, source, updated_at FROM ah_prices',
      ).all()
      rows = res.results || []
    } catch {
      await env.DB.prepare(
        `CREATE TABLE IF NOT EXISTS ah_prices (
          item_id INTEGER PRIMARY KEY,
          price_copper INTEGER NOT NULL,
          source TEXT NOT NULL DEFAULT 'baseline',
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        )`,
      ).run()
    }

    const lastSyncRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'last_ah_sync'",
    ).first()
    const sourceLabelRow = await env.DB.prepare(
      "SELECT value FROM guild_meta WHERE key = 'ah_source_label'",
    ).first()
    const lastSync = lastSyncRow?.value || null

    if (blizzardConfigured) {
      const stale = !lastSync || Date.now() - new Date(lastSync).getTime() > AH_SYNC_INTERVAL_MS
      if (stale) {
        ctx.waitUntil(
          syncBlizzardAhPrices(env).catch((err) => {
            console.error(JSON.stringify({ event: 'blizzard_ah_sync_error', error: String(err) }))
          }),
        )
      }
    }

    const prices = {}
    const sources = {}
    const updatedAtMap = {}
    for (const row of rows) {
      prices[row.item_id] = Number(row.price_copper)
      sources[row.item_id] = row.source || 'guild'
      updatedAtMap[row.item_id] = row.updated_at
    }

    return jsonCached(
      request,
      {
        prices,
        sources,
        updatedAtMap,
        lastSync,
        sourceLabel:
          sourceLabelRow?.value ||
          (rows.length > 0
            ? `Precios compartidos de hermandad · ${rulesetLabel}`
            : `Precios base calibrados · ${rulesetLabel}`),
        blizzardConfigured,
        region: rulesetLabel,
      },
      { maxAge: 300, swr: 1500 },
    )
  }

  if (path === '/api/professions/prices' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user) return json({ error: 'Iniciá sesión para actualizar precios de subasta.' }, 401)
    if (!canWriteBooks(user)) {
      return json(
        { error: 'Solo los miembros habilitados de Starbomb pueden actualizar precios de subasta.' },
        403,
      )
    }

    const body = await readJson(request)
    if (!body) return json({ error: 'Datos inválidos.' }, 400)

    await env.DB.prepare(
      `CREATE TABLE IF NOT EXISTS ah_prices (
        item_id INTEGER PRIMARY KEY,
        price_copper INTEGER NOT NULL,
        source TEXT NOT NULL DEFAULT 'baseline',
        updated_at TEXT NOT NULL DEFAULT (datetime('now'))
      )`,
    ).run()

    const updatesMap = new Map()

    if (body.prices && typeof body.prices === 'object') {
      for (const [rawId, rawVal] of Object.entries(body.prices)) {
        const itemId = Number(rawId)
        const meta = REAGENTS[itemId]
        if (!meta || meta.vendor) continue
        const copper = parseCopperValue(rawVal)
        if (copper > 0 && copper <= 99999999) {
          updatesMap.set(itemId, copper)
        }
      }
    }

    if (typeof body.bulkText === 'string' && body.bulkText.trim()) {
      for (const entry of parseBulkPriceText(body.bulkText)) {
        updatesMap.set(entry.itemId, entry.priceCopper)
      }
    }

    if (updatesMap.size === 0) {
      return json(
        { error: 'No se detectaron precios válidos. Usá formatos como "Flor de paz; 2p 50c" o valores en cobre.' },
        400,
      )
    }

    const updatedAt = new Date().toISOString()
    const statements = []
    for (const [itemId, priceCopper] of updatesMap.entries()) {
      statements.push(
        env.DB.prepare(
          `INSERT INTO ah_prices (item_id, price_copper, source, updated_at)
           VALUES (?, ?, 'guild', ?)
           ON CONFLICT(item_id) DO UPDATE SET
             price_copper = excluded.price_copper,
             source = 'guild',
             updated_at = excluded.updated_at`,
        ).bind(itemId, priceCopper, updatedAt),
      )
    }

    const rulesetLabel = `${(env.BLIZZARD_REGION || 'eu').toUpperCase()}-${(env.BLIZZARD_RULESET || 'rp').toUpperCase()}`
    statements.push(
      env.DB.prepare("INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('last_ah_sync', ?)").bind(
        updatedAt,
      ),
      env.DB.prepare(
        "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('ah_source_label', ?)",
      ).bind(`Subasta ${rulesetLabel} · Actualizado por la hermandad`),
    )

    await env.DB.batch(statements)
    return json({ ok: true, updatedCount: updatesMap.size, updatedAt })
  }

  if (path === '/api/professions/prices/sync' && method === 'POST') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json(
        { error: 'Solo los administradores pueden sincronizar la Subasta desde la API de Blizzard.' },
        403,
      )
    }
    try {
      const result = await syncBlizzardAhPrices(env, { force: true })
      return json(result)
    } catch (err) {
      console.error(JSON.stringify({ event: 'blizzard_manual_sync_failed', error: String(err) }))
      return json(
        { error: err.message || 'No se pudo sincronizar con la API de Blizzard EU-RP.' },
        502,
      )
    }
  }

  // ---------- ADMIN: GESTIÓN DE MIEMBROS (SIN EXPONER MAILS) ----------
  if (path === '/api/admin/users' && method === 'GET') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los administradores pueden ver y gestionar cuentas.' }, 403)
    }
    const { results } = await env.DB.prepare(
      `SELECT u.id,
         COALESCE(NULLIF(u.main_character_name, ''), 'Sin personaje declarado') as username,
         u.main_character_name, u.role, u.created_at,
         (SELECT COUNT(*) FROM characters c WHERE c.user_id = u.id) as character_count,
         (SELECT GROUP_CONCAT(c.name, ', ') FROM characters c WHERE c.user_id = u.id) as character_names
       FROM users u
       ORDER BY
         CASE u.role WHEN 'pending' THEN 0 WHEN 'member' THEN 1 ELSE 2 END,
         u.created_at DESC`,
    ).all()
    return json({ users: results || [] })
  }

  const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/)
  if (adminUserMatch && method === 'PATCH') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los administradores pueden cambiar roles.' }, 403)
    }
    const targetId = decodeURIComponent(adminUserMatch[1])
    const body = await readJson(request)
    const nextRole = String(body?.role || '')
    if (!VALID_ROLES.has(nextRole)) {
      return json({ error: 'Rol inválido. Usá pending, member o admin.' }, 400)
    }
    if (targetId === user.id && nextRole !== 'admin') {
      return json({ error: 'No podés quitarte tu propio rol de administrador.' }, 400)
    }

    const target = await env.DB.prepare('SELECT id FROM users WHERE id = ?').bind(targetId).first()
    if (!target) return json({ error: 'Cuenta no encontrada.' }, 404)

    await env.DB.prepare('UPDATE users SET role = ? WHERE id = ?').bind(nextRole, targetId).run()
    const updated = await env.DB.prepare(
      `SELECT u.id,
         COALESCE(NULLIF(u.main_character_name, ''), 'Sin personaje declarado') as username,
         u.main_character_name, u.role, u.created_at,
         (SELECT COUNT(*) FROM characters c WHERE c.user_id = u.id) as character_count,
         (SELECT GROUP_CONCAT(c.name, ', ') FROM characters c WHERE c.user_id = u.id) as character_names
       FROM users u WHERE u.id = ?`,
    )
      .bind(targetId)
      .first()
    return json({ user: updated })
  }

  if (adminUserMatch && method === 'DELETE') {
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo los administradores pueden eliminar cuentas.' }, 403)
    }
    const targetId = decodeURIComponent(adminUserMatch[1])
    if (targetId === user.id) {
      return json({ error: 'No podés eliminar tu propia cuenta.' }, 400)
    }
    // Elimina en cascada capítulos, personajes/libros, sesiones y vínculos del tracker para no dejar libros huérfanos
    await env.DB.prepare(
      'DELETE FROM book_chapters WHERE character_id IN (SELECT id FROM characters WHERE user_id = ?)',
    )
      .bind(targetId)
      .run()
    await env.DB.prepare('DELETE FROM characters WHERE user_id = ?').bind(targetId).run()
    await env.DB.prepare("UPDATE tracked_characters SET owner_user_id = '' WHERE owner_user_id = ?")
      .bind(targetId)
      .run()
    await env.DB.prepare('DELETE FROM sessions WHERE user_id = ?').bind(targetId).run()
    await env.DB.prepare('DELETE FROM users WHERE id = ?').bind(targetId).run()
    return json({ ok: true })
  }

  // ============================================================
  // MÉTRICAS PRIVADAS (/metrics con contraseña)
  // ============================================================
  const METRICS_COOKIE = 'starbomb_metrics_auth'
  const METRICS_TTL_SECONDS = 60 * 60 * 12 // 12 horas

  const buildMetricsCookie = (token) => {
    const secure = url.protocol === 'https:' ? '; Secure' : ''
    return `${METRICS_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${METRICS_TTL_SECONDS}${secure}`
  }

  const clearMetricsCookie = () => {
    const secure = url.protocol === 'https:' ? '; Secure' : ''
    return `${METRICS_COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure}`
  }

  const safeStringEqual = (a, b) => {
    const strA = String(a || '')
    const strB = String(b || '')
    if (strA.length !== strB.length || strA.length === 0) return false
    let diff = 0
    for (let i = 0; i < strA.length; i += 1) {
      diff |= strA.charCodeAt(i) ^ strB.charCodeAt(i)
    }
    return diff === 0
  }

  const getMetricsPasswordConfig = async () => {
    const envSecret = String(env.METRICS_PASSWORD || '').trim()
    if (envSecret) {
      return { mode: 'env', secret: envSecret }
    }
    try {
      const row = await env.DB.prepare(
        "SELECT value FROM guild_meta WHERE key = 'metrics_password_hash'",
      ).first()
      if (row?.value) {
        return { mode: 'db', hash: String(row.value) }
      }
    } catch {
      // Sin configurar aún
    }
    return { mode: 'none' }
  }

  const getExpectedMetricsToken = async (cfg) => {
    if (!cfg || cfg.mode === 'none') return ''
    const seed = cfg.mode === 'env' ? cfg.secret : cfg.hash
    return hashToken(`sb_metrics_session_v1:${seed}`)
  }

  const isMetricsAuthorized = async () => {
    const cfg = await getMetricsPasswordConfig()
    if (cfg.mode === 'none') return false
    const cookies = parseCookies(request)
    const token = cookies[METRICS_COOKIE] || ''
    if (!token) return false
    const expected = await getExpectedMetricsToken(cfg)
    return safeStringEqual(token, expected)
  }

  if (path === '/api/metrics/hit' && method === 'POST') {
    const ua = String(request.headers.get('User-Agent') || '')
    // Ignorar bots/crawlers conocidos
    if (/bot|crawler|spider|slurp|headless|lighthouse|curl|wget/i.test(ua)) {
      return json({ ok: true, skipped: true })
    }
    const body = await readJson(request)
    const rawPath = String(body?.path || '/').split('?')[0].split('#')[0].trim() || '/'
    if (rawPath.startsWith('/metrics') || rawPath.startsWith('/api/')) {
      return json({ ok: true, skipped: true })
    }
    const cleanPath = rawPath.slice(0, 180)
    const routeName = String(body?.route_name || '').slice(0, 60)

    let deviceType = 'desktop'
    if (/ipad|tablet|playbook|silk/i.test(ua)) {
      deviceType = 'tablet'
    } else if (/mobi|android|iphone|ipod|blackberry|iemobile|opera mini/i.test(ua)) {
      deviceType = 'mobile'
    }

    const country = String(request.cf?.country || '').toUpperCase().slice(0, 8)
    let referrerHost = 'directo'
    const rawRef = String(body?.referrer || request.headers.get('Referer') || '').trim()
    if (rawRef) {
      try {
        const refUrl = new URL(rawRef)
        if (refUrl.host && refUrl.host !== url.host) {
          referrerHost = refUrl.host.replace(/^www\./, '').slice(0, 100)
        }
      } catch {
        // Referrer inválido: dejar 'directo'
      }
    }

    const ip =
      request.headers.get('CF-Connecting-IP') ||
      request.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() ||
      'local'
    const dayKey = new Date().toISOString().slice(0, 10)
    const visitorHash = (await hashToken(`${ip}|${ua}|${dayKey}`)).slice(0, 24)
    const user = await getAuthUser(request, env.DB).catch(() => null)
    const userId = user?.id || ''

    const writePromise = env.DB.prepare(
      `INSERT INTO page_views (path, route_name, visitor_hash, user_id, device_type, country, referrer_host)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    )
      .bind(cleanPath, routeName, visitorHash, userId, deviceType, country, referrerHost)
      .run()
      .catch(() => {})

    if (ctx && typeof ctx.waitUntil === 'function') {
      ctx.waitUntil(writePromise)
    } else {
      await writePromise
    }
    return json({ ok: true })
  }

  if (path === '/api/metrics/status' && method === 'GET') {
    const cfg = await getMetricsPasswordConfig()
    const authorized = cfg.mode !== 'none' ? await isMetricsAuthorized() : false
    let canConfigure = false
    if (cfg.mode === 'none') {
      const user = await getAuthUser(request, env.DB).catch(() => null)
      canConfigure = Boolean(user && user.role === 'admin')
    }
    return json({
      configured: cfg.mode !== 'none',
      source: cfg.mode,
      authorized,
      canConfigure,
    })
  }

  if (path === '/api/metrics/setup' && method === 'POST') {
    const cfg = await getMetricsPasswordConfig()
    if (cfg.mode !== 'none') {
      return json({ error: 'La contraseña de métricas ya está configurada.' }, 409)
    }
    const user = await getAuthUser(request, env.DB)
    if (!user || user.role !== 'admin') {
      return json({ error: 'Solo un administrador puede definir la contraseña inicial de métricas.' }, 403)
    }
    const body = await readJson(request)
    const password = String(body?.password || '').trim()
    if (password.length < 6) {
      return json({ error: 'La contraseña debe tener al menos 6 caracteres.' }, 400)
    }
    const hashed = await hashPassword(password)
    await env.DB.prepare(
      "INSERT OR REPLACE INTO guild_meta (key, value) VALUES ('metrics_password_hash', ?)",
    )
      .bind(hashed)
      .run()
    const token = await getExpectedMetricsToken({ mode: 'db', hash: hashed })
    return json({ ok: true }, 200, { 'Set-Cookie': buildMetricsCookie(token) })
  }

  if (path === '/api/metrics/auth' && method === 'POST') {
    const cfg = await getMetricsPasswordConfig()
    if (cfg.mode === 'none') {
      return json(
        { error: 'Todavía no se configuró una contraseña para /metrics.' },
        503,
      )
    }
    const body = await readJson(request)
    const password = String(body?.password || '')
    if (!password) {
      return json({ error: 'Ingresá la contraseña.' }, 400)
    }

    let valid = false
    if (cfg.mode === 'env') {
      valid = safeStringEqual(password, cfg.secret)
    } else if (cfg.mode === 'db') {
      valid = await verifyPassword(password, cfg.hash)
    }

    if (!valid) {
      return json({ error: 'Contraseña incorrecta.' }, 401)
    }
    const token = await getExpectedMetricsToken(cfg)
    return json({ ok: true }, 200, { 'Set-Cookie': buildMetricsCookie(token) })
  }

  if (path === '/api/metrics/logout' && method === 'POST') {
    return json({ ok: true }, 200, { 'Set-Cookie': clearMetricsCookie() })
  }

  if (path === '/api/metrics/overview' && method === 'GET') {
    const authorized = await isMetricsAuthorized()
    if (!authorized) {
      return json({ error: 'Acceso restringido. Ingresá la contraseña del panel.' }, 401)
    }

    const rawDays = Number.parseInt(url.searchParams.get('days') || '30', 10)
    const days = [7, 30, 90].includes(rawDays) ? rawDays : 30
    const windowExpr = `-${days} days`

    const [
      kpiPeriod,
      kpiToday,
      kpi24h,
      kpiAllTime,
      dailyRes,
      topPathsRes,
      devicesRes,
      countriesRes,
      referrersRes,
      usersRoleRes,
      activeSessionsRow,
      contentStatsRow,
      userActivityRes,
    ] = await Promise.all([
      env.DB.prepare(
        `SELECT
           COUNT(*) as total_views,
           COUNT(DISTINCT visitor_hash) as unique_visitors,
           SUM(CASE WHEN user_id != '' THEN 1 ELSE 0 END) as logged_views,
           SUM(CASE WHEN user_id = '' THEN 1 ELSE 0 END) as guest_views,
           COUNT(DISTINCT CASE WHEN user_id != '' THEN user_id END) as active_users
         FROM page_views
         WHERE created_at >= datetime('now', ?)`,
      )
        .bind(windowExpr)
        .first(),
      env.DB.prepare(
        `SELECT COUNT(*) as views, COUNT(DISTINCT visitor_hash) as uniques
         FROM page_views
         WHERE date(created_at) = date('now')`,
      ).first(),
      env.DB.prepare(
        `SELECT COUNT(*) as views, COUNT(DISTINCT visitor_hash) as uniques
         FROM page_views
         WHERE created_at >= datetime('now', '-1 day')`,
      ).first(),
      env.DB.prepare('SELECT COUNT(*) as views FROM page_views').first(),
      env.DB.prepare(
        `SELECT
           date(created_at) as day,
           COUNT(*) as views,
           COUNT(DISTINCT visitor_hash) as uniques,
           SUM(CASE WHEN user_id != '' THEN 1 ELSE 0 END) as logged_views
         FROM page_views
         WHERE created_at >= datetime('now', ?)
         GROUP BY date(created_at)
         ORDER BY day ASC`,
      )
        .bind(windowExpr)
        .all(),
      env.DB.prepare(
        `SELECT path, COUNT(*) as views, COUNT(DISTINCT visitor_hash) as uniques
         FROM page_views
         WHERE created_at >= datetime('now', ?)
         GROUP BY path
         ORDER BY views DESC
         LIMIT 15`,
      )
        .bind(windowExpr)
        .all(),
      env.DB.prepare(
        `SELECT device_type, COUNT(*) as views
         FROM page_views
         WHERE created_at >= datetime('now', ?)
         GROUP BY device_type
         ORDER BY views DESC`,
      )
        .bind(windowExpr)
        .all(),
      env.DB.prepare(
        `SELECT COALESCE(NULLIF(country, ''), 'Desconocido') as country, COUNT(*) as views
         FROM page_views
         WHERE created_at >= datetime('now', ?)
         GROUP BY country
         ORDER BY views DESC
         LIMIT 10`,
      )
        .bind(windowExpr)
        .all(),
      env.DB.prepare(
        `SELECT COALESCE(NULLIF(referrer_host, ''), 'directo') as referrer, COUNT(*) as views
         FROM page_views
         WHERE created_at >= datetime('now', ?)
         GROUP BY referrer
         ORDER BY views DESC
         LIMIT 10`,
      )
        .bind(windowExpr)
        .all(),
      env.DB.prepare(
        `SELECT role, COUNT(*) as total FROM users GROUP BY role`,
      ).all(),
      env.DB.prepare(
        `SELECT COUNT(DISTINCT user_id) as active_sessions FROM sessions WHERE expires_at > datetime('now')`,
      ).first(),
      env.DB.prepare(
        `SELECT
           (SELECT COUNT(*) FROM characters) as books_count,
           (SELECT COUNT(*) FROM book_chapters WHERE published = 1) as chapters_count,
           (SELECT COUNT(*) FROM chapter_reactions) as chapter_reactions_count,
           (SELECT COUNT(*) FROM board_posts WHERE type = 'event') as events_count,
           (SELECT COUNT(*) FROM board_posts WHERE type != 'event') as requests_count,
           (SELECT COUNT(*) FROM board_event_signups) as event_signups_count,
           (SELECT COUNT(*) FROM gallery_items WHERE COALESCE(entry_type, 'image') = 'image') as gallery_images_count,
           (SELECT COUNT(*) FROM gallery_items WHERE entry_type = 'dungeon') as gallery_dungeons_count,
           (SELECT COUNT(*) FROM tracked_characters) as roster_characters_count,
           (SELECT COUNT(*) FROM tracked_characters WHERE COALESCE(owner_user_id, '') != '') as linked_alters_count,
           (SELECT COUNT(*) FROM user_achievements) as achievements_unlocked_count`,
      ).first(),
      env.DB.prepare(
        `SELECT
           u.id,
           COALESCE(NULLIF(u.main_character_name, ''), u.username, 'Sin personaje') as display_name,
           u.role,
           u.created_at,
           (SELECT COUNT(*) FROM characters c WHERE c.user_id = u.id) as books_count,
           (SELECT COUNT(*) FROM book_chapters bc JOIN characters c ON c.id = bc.character_id WHERE c.user_id = u.id AND bc.published = 1) as chapters_count,
           (SELECT COUNT(*) FROM board_posts bp WHERE bp.author_user_id = u.id) as board_posts_count,
           (SELECT COUNT(*) FROM gallery_items g WHERE g.uploaded_by = u.id) as gallery_uploads_count,
           (SELECT COUNT(*) FROM tracked_characters tc WHERE tc.owner_user_id = u.id) as linked_chars_count,
           (SELECT COUNT(*) FROM page_views pv WHERE pv.user_id = u.id AND pv.created_at >= datetime('now', ?)) as views_period,
           (SELECT MAX(pv.created_at) FROM page_views pv WHERE pv.user_id = u.id) as last_seen_at
         FROM users u
         ORDER BY views_period DESC, u.created_at DESC
         LIMIT 60`,
      )
        .bind(windowExpr)
        .all(),
    ])

    // Rellenar días sin visitas con 0 para una serie temporal continua
    const dailyMap = new Map()
    for (const row of dailyRes.results || []) {
      dailyMap.set(row.day, {
        day: row.day,
        views: Number(row.views || 0),
        uniques: Number(row.uniques || 0),
        logged_views: Number(row.logged_views || 0),
      })
    }
    const dailySeries = []
    const nowUtc = new Date()
    for (let i = days - 1; i >= 0; i -= 1) {
      const d = new Date(Date.UTC(nowUtc.getUTCFullYear(), nowUtc.getUTCMonth(), nowUtc.getUTCDate() - i))
      const key = d.toISOString().slice(0, 10)
      dailySeries.push(dailyMap.get(key) || { day: key, views: 0, uniques: 0, logged_views: 0 })
    }

    const rolesSummary = { admin: 0, member: 0, pending: 0, total: 0 }
    for (const r of usersRoleRes.results || []) {
      const count = Number(r.total || 0)
      rolesSummary.total += count
      if (r.role === 'admin' || r.role === 'member' || r.role === 'pending') {
        rolesSummary[r.role] = count
      }
    }

    return json({
      days,
      generated_at: new Date().toISOString(),
      traffic: {
        period_views: Number(kpiPeriod?.total_views || 0),
        period_uniques: Number(kpiPeriod?.unique_visitors || 0),
        logged_views: Number(kpiPeriod?.logged_views || 0),
        guest_views: Number(kpiPeriod?.guest_views || 0),
        active_users: Number(kpiPeriod?.active_users || 0),
        today_views: Number(kpiToday?.views || 0),
        today_uniques: Number(kpiToday?.uniques || 0),
        last_24h_views: Number(kpi24h?.views || 0),
        last_24h_uniques: Number(kpi24h?.uniques || 0),
        all_time_views: Number(kpiAllTime?.views || 0),
      },
      daily: dailySeries,
      top_paths: (topPathsRes.results || []).map((r) => ({
        path: r.path,
        views: Number(r.views || 0),
        uniques: Number(r.uniques || 0),
      })),
      devices: (devicesRes.results || []).map((r) => ({
        device_type: r.device_type || 'desktop',
        views: Number(r.views || 0),
      })),
      countries: (countriesRes.results || []).map((r) => ({
        country: r.country,
        views: Number(r.views || 0),
      })),
      referrers: (referrersRes.results || []).map((r) => ({
        referrer: r.referrer,
        views: Number(r.views || 0),
      })),
      guild: {
        users: rolesSummary,
        active_sessions: Number(activeSessionsRow?.active_sessions || 0),
        books_count: Number(contentStatsRow?.books_count || 0),
        chapters_count: Number(contentStatsRow?.chapters_count || 0),
        chapter_reactions_count: Number(contentStatsRow?.chapter_reactions_count || 0),
        events_count: Number(contentStatsRow?.events_count || 0),
        requests_count: Number(contentStatsRow?.requests_count || 0),
        event_signups_count: Number(contentStatsRow?.event_signups_count || 0),
        gallery_images_count: Number(contentStatsRow?.gallery_images_count || 0),
        gallery_dungeons_count: Number(contentStatsRow?.gallery_dungeons_count || 0),
        roster_characters_count: Number(contentStatsRow?.roster_characters_count || 0),
        linked_alters_count: Number(contentStatsRow?.linked_alters_count || 0),
        achievements_unlocked_count: Number(contentStatsRow?.achievements_unlocked_count || 0),
      },
      users_activity: (userActivityRes.results || []).map((u) => ({
        id: u.id,
        display_name: u.display_name,
        role: u.role,
        created_at: u.created_at,
        books_count: Number(u.books_count || 0),
        chapters_count: Number(u.chapters_count || 0),
        board_posts_count: Number(u.board_posts_count || 0),
        gallery_uploads_count: Number(u.gallery_uploads_count || 0),
        linked_chars_count: Number(u.linked_chars_count || 0),
        views_period: Number(u.views_period || 0),
        last_seen_at: u.last_seen_at || null,
      })),
    })
  }

  return json({ error: 'Ruta de API no encontrada.' }, 404)
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url)
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, ctx)
      } catch (err) {
        console.error(
          JSON.stringify({
            event: 'api_unhandled_error',
            path: url.pathname,
            method: request.method,
            error: err?.message || String(err),
          }),
        )
        return json({ error: 'Error interno del servidor.' }, 500)
      }
    }
    if (env.ASSETS) {
      return env.ASSETS.fetch(request)
    }
    return new Response('Not found', { status: 404 })
  },

  async scheduled(controller, env, ctx) {
    ctx.waitUntil(
      (async () => {
        await ensureDatabaseReady(env.DB)

        if (isDiscordConfigured(env)) {
          try {
            const result = await syncDiscordChannelReadOnly(env)
            console.log(
              JSON.stringify({
                event: 'discord_cron_sync',
                cron: controller.cron,
                count: result.count,
                channelName: result.channelName,
              }),
            )
          } catch (err) {
            console.error(
              JSON.stringify({
                event: 'discord_cron_sync_error',
                cron: controller.cron,
                error: err?.message || String(err),
              }),
            )
          }
        }

        if (isBlizzardConfigured(env)) {
          try {
            const lastAhRow = await env.DB.prepare(
              "SELECT value FROM guild_meta WHERE key = 'last_ah_sync'",
            ).first()
            const lastGuildRow = await env.DB.prepare(
              "SELECT value FROM guild_meta WHERE key = 'last_guild_sync'",
            ).first()

            const lastAhSync = lastAhRow?.value || null
            const lastGuildSync = lastGuildRow?.value || null
            const ahStale =
              !lastAhSync || Date.now() - new Date(lastAhSync).getTime() > AH_SYNC_INTERVAL_MS
            const guildStale =
              !lastGuildSync || Date.now() - new Date(lastGuildSync).getTime() > AH_SYNC_INTERVAL_MS

            // Alterna AH y Roster en ticks distintos de 5 min para mantener CPU y subrequests holgados
            if (ahStale) {
              const ahResult = await syncBlizzardAhPrices(env)
              console.log(
                JSON.stringify({
                  event: 'blizzard_ah_cron_sync',
                  cron: controller.cron,
                  updatedCount: ahResult.updatedCount,
                  ruleset: ahResult.ruleset,
                }),
              )
            } else if (guildStale) {
              const guildResult = await syncBlizzardGuildRoster(env)
              await syncAndLoadGuildAchievements(env.DB, { publishChronicles: true }).catch(() => {})
              console.log(
                JSON.stringify({
                  event: 'blizzard_guild_cron_sync',
                  cron: controller.cron,
                  membersCount: guildResult.membersCount,
                  professionsFetched: guildResult.professionsFetched,
                  avatarsFetched: guildResult.avatarsFetched,
                }),
              )
            }
          } catch (err) {
            console.error(
              JSON.stringify({
                event: 'blizzard_cron_sync_error',
                cron: controller.cron,
                error: err?.message || String(err),
              }),
            )
          }
        }
      })(),
    )
  },
}
