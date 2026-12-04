import { applyTrackerEventsToDb, parseTrackerMessage, stripAnsi } from './tracker.js'

const CATEGORY_KEYWORDS = [
  { key: 'taberna', patterns: [/\[taberna\]/i, /\btaberna\b/i, /\bposada\b/i, /\bchimenea\b/i] },
  { key: 'expedicion', patterns: [/\[expedici[oó]n\]/i, /\bexpedici[oó]n\b/i, /\bviaje\b/i, /\bmisi[oó]n\b/i, /\bcampa[nñ]a\b/i] },
  { key: 'combate', patterns: [/\[combate\]/i, /\bcombate\b/i, /\bbatalla\b/i, /\bemboscada\b/i, /\bherida\b/i] },
  { key: 'lore', patterns: [/\[lore\]/i, /\[cr[oó]nica\]/i, /\bgrimorio\b/i, /\bcap[ií]tulo\b/i, /\barchivo\b/i] },
]

export function inferCategory(content) {
  for (const entry of CATEGORY_KEYWORDS) {
    if (entry.patterns.some((rx) => rx.test(content))) {
      return entry.key
    }
  }
  return 'lore'
}

export function extractCharacterTag(content, fallbackAuthor) {
  // Soporta formatos comunes en logs de rol en Discord:
  // "[PJ: Kaelen] ...", "**Kaelen**: ...", "[Kaelen] ..."
  const pjMatch = content.match(/\[(?:pj|personaje)\s*:\s*([^\]]+)\]/i)
  if (pjMatch) return pjMatch[1].trim()

  const boldMatch = content.match(/^\*\*([^*]{2,32})\*\*\s*[:—-]/)
  if (boldMatch) return boldMatch[1].trim()

  const bracketMatch = content.match(/^\[([A-Za-zÀ-ÿ0-9 '\-]{2,28})\]/)
  if (
    bracketMatch &&
    !['taberna', 'expedicion', 'expedición', 'combate', 'lore', 'crónica', 'cronica'].includes(
      bracketMatch[1].trim().toLowerCase(),
    )
  ) {
    return bracketMatch[1].trim()
  }

  return fallbackAuthor
}

export function cleanMessageContent(content) {
  return content
    .replace(/\[(?:taberna|expedici[oó]n|combate|lore|cr[oó]nica)\]\s*/gi, '')
    .replace(/\[(?:pj|personaje)\s*:\s*[^\]]+\]\s*/gi, '')
    .trim()
}

export function isDiscordConfigured(env) {
  return Boolean(env.DISCORD_BOT_TOKEN && env.DISCORD_CHANNEL_ID)
}

/**
 * Integración estrictamente de SOLO LECTURA con Discord.
 * Usa GET /channels/{channel_id}/messages y guarda en D1 para filtrar y renderizar rápido.
 */
export async function syncDiscordChannelReadOnly(env) {
  if (!isDiscordConfigured(env)) {
    return {
      synced: false,
      mode: 'demo',
      count: 0,
      message:
        'Discord aún no está configurado (faltan secrets DISCORD_BOT_TOKEN y DISCORD_CHANNEL_ID). Mostrando crónicas de ejemplo.',
    }
  }

  const channelId = String(env.DISCORD_CHANNEL_ID).trim()
  const authHeaders = {
    Authorization: `Bot ${String(env.DISCORD_BOT_TOKEN).trim()}`,
    'User-Agent': 'StarbombGuildReader/1.0',
  }

  // Detecta el nombre real del canal en Discord (solo lectura)
  let channelName = env.DISCORD_CHANNEL_NAME || '#cronicas-rol'
  try {
    const chRes = await fetch(`https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}`, {
      method: 'GET',
      headers: authHeaders,
    })
    if (chRes.ok) {
      const chData = await chRes.json()
      if (chData?.name) {
        channelName = `#${chData.name}`
        await env.DB.prepare(
          `INSERT INTO guild_meta (key, value) VALUES ('discord_channel_name', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
        )
          .bind(channelName)
          .run()
      }
    }
  } catch {
    // Mantiene el nombre fallback si falla la consulta de metadata del canal
  }

  // Trae hasta 3 páginas (300 mensajes recientes) para reconstruir historial completo de progresión
  const messages = []
  let beforeId = ''
  for (let page = 0; page < 3; page++) {
    const qs = beforeId ? `limit=100&before=${encodeURIComponent(beforeId)}` : 'limit=100'
    const url = `https://discord.com/api/v10/channels/${encodeURIComponent(channelId)}/messages?${qs}`
    const res = await fetch(url, {
      method: 'GET',
      headers: authHeaders,
    })

    if (!res.ok) {
      if (page > 0) break
      const errText = await res.text().catch(() => '')
      throw new Error(`Discord API respondió ${res.status}: ${errText.slice(0, 180)}`)
    }

    const batch = await res.json()
    if (!Array.isArray(batch) || batch.length === 0) break
    messages.push(...batch)
    if (batch.length < 100) break
    beforeId = String(batch[batch.length - 1].id || '')
    if (!beforeId) break
  }

  const nowIso = new Date().toISOString()
  let imported = 0
  const trackerEvents = []

  for (const msg of messages) {
    if (!msg || !msg.id) continue

    const parsedTracker = parseTrackerMessage(msg)
    const rawText = (msg.content || '').trim()
    const embedDesc = Array.isArray(msg.embeds)
      ? msg.embeds.map((e) => [e.title, e.description].filter(Boolean).join(' — ')).join('\n')
      : ''
    const combined = stripAnsi([rawText === '...' ? '' : rawText, embedDesc].filter(Boolean).join('\n')).trim()
    if (!combined && (!msg.attachments || msg.attachments.length === 0)) continue

    const authorName = msg.author?.global_name || msg.author?.username || 'Aventurero'
    const discordAvatar = msg.author?.avatar
      ? `https://cdn.discordapp.com/avatars/${msg.author.id}/${msg.author.avatar}.png?size=128`
      : ''

    let category = inferCategory(combined)
    let characterTag = extractCharacterTag(combined, authorName)
    let cleaned = cleanMessageContent(combined) || '(Adjunto compartido en el canal)'
    let authorAvatar = discordAvatar

    if (parsedTracker) {
      trackerEvents.push(parsedTracker)
      category = parsedTracker.category || 'progreso'
      characterTag = parsedTracker.characterName
      cleaned = parsedTracker.summary || cleaned
      if (parsedTracker.avatarUrl) {
        authorAvatar = parsedTracker.avatarUrl
      }
    }

    const attachments = Array.isArray(msg.attachments)
      ? msg.attachments
          .filter((a) => a && a.url)
          .map((a) => ({ url: a.url, filename: a.filename || 'adjunto', contentType: a.content_type || '' }))
      : []

    await env.DB.prepare(
      `INSERT INTO discord_logs
        (id, author_name, author_avatar, character_tag, category, content, attachments_json, channel_name, posted_at, synced_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
        author_name = excluded.author_name,
        author_avatar = excluded.author_avatar,
        character_tag = excluded.character_tag,
        category = excluded.category,
        content = excluded.content,
        attachments_json = excluded.attachments_json,
        channel_name = excluded.channel_name,
        posted_at = excluded.posted_at,
        synced_at = excluded.synced_at`,
    )
      .bind(
        String(msg.id),
        authorName,
        authorAvatar,
        characterTag,
        category,
        cleaned,
        JSON.stringify(attachments),
        channelName,
        msg.timestamp || nowIso,
        nowIso,
      )
      .run()
    imported++
  }

  const profilesUpdated = await applyTrackerEventsToDb(env.DB, trackerEvents)

  // Limpia los logs de ejemplo apenas se importan mensajes reales del canal
  if (imported > 0) {
    await env.DB.prepare("DELETE FROM discord_logs WHERE id LIKE 'seed-log-%'").run()
  }

  await env.DB.prepare(
    `INSERT INTO guild_meta (key, value) VALUES ('last_discord_sync', ?)
     ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
  )
    .bind(nowIso)
    .run()

  return {
    synced: true,
    mode: 'discord',
    count: imported,
    profilesUpdated,
    channelName,
    syncedAt: nowIso,
  }
}
