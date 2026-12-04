import { characterSheetPath } from './wowhead'

function normalizeText(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * Construye los patrones de búsqueda para un directorio de personajes.
 * Prioriza nombres completos más largos y también habilita el primer nombre
 * (cuando no es ambiguo o priorizando quien tiene libro / mayor nivel).
 */
export function buildMentionIndex(directory = []) {
  if (!Array.isArray(directory) || directory.length === 0) return null

  const normalizedList = directory
    .filter((entry) => entry && entry.name)
    .map((entry) => {
      const name = String(entry.name).trim()
      const nameKey = entry.name_key || normalizeText(name)
      const to = entry.to || (entry.book_id ? `/libro/${entry.book_id}` : characterSheetPath(nameKey))
      return {
        ...entry,
        name,
        name_key: nameKey,
        to,
        hasBook: Boolean(entry.book_id),
      }
    })

  // Ordenar: primero quienes tienen libro, luego mayor nivel, luego alfabético
  const ranked = [...normalizedList].sort(
    (a, b) =>
      Number(b.hasBook) - Number(a.hasBook) ||
      Number(b.level || 0) - Number(a.level || 0) ||
      a.name.localeCompare(b.name, 'es'),
  )

  const aliasToEntry = new Map()
  for (const item of ranked) {
    const fullNorm = normalizeText(item.name)
    if (fullNorm && !aliasToEntry.has(fullNorm)) {
      aliasToEntry.set(fullNorm, item)
    }
    const hyphenNorm = fullNorm.replace(/\s+/g, '-')
    if (hyphenNorm && !aliasToEntry.has(hyphenNorm)) {
      aliasToEntry.set(hyphenNorm, item)
    }
    const firstWord = fullNorm.split(/\s+/)[0]
    if (firstWord && firstWord.length >= 3 && !aliasToEntry.has(firstWord)) {
      aliasToEntry.set(firstWord, item)
    }
  }

  const sortedAliases = [...aliasToEntry.keys()].sort((a, b) => b.length - a.length)
  if (sortedAliases.length === 0) return null

  // Coincide @alias en texto normalizado (insensible a tildes/mayúsculas)
  // Exige frontera previa no alfanumérica (evita correos como alguien@ejemplo.com)
  // y frontera posterior no alfanumérica (permite coma, punto, paréntesis, etc.).
  const pattern = new RegExp(
    `(^|[^\\p{L}\\p{N}_])@(${sortedAliases.map(escapeRegExp).join('|')})(?=$|[^\\p{L}\\p{N}_-])`,
    'giu',
  )

  return { aliasToEntry, pattern, entries: ranked }
}

/**
 * Normaliza un string manteniendo un mapa índice-normalizado -> índice-original
 * para poder recortar exactamente el texto original respetando tildes y mayúsculas.
 */
function normalizeWithOffsets(text) {
  let norm = ''
  const normToOrig = []
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    const stripped = ch
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
    for (let j = 0; j < stripped.length; j += 1) {
      norm += stripped[j]
      normToOrig.push(i)
    }
  }
  normToOrig.push(text.length)
  return { norm, normToOrig }
}

/**
 * Divide un texto en segmentos de texto plano y menciones clicables `@Personaje`.
 * Seguro para renderizar en Vue sin `v-html`.
 */
export function parseBookMentions(text, directoryOrIndex) {
  const source = String(text ?? '')
  if (!source) return []
  if (!source.includes('@')) return [{ type: 'text', text: source }]

  const index =
    directoryOrIndex && directoryOrIndex.aliasToEntry
      ? directoryOrIndex
      : buildMentionIndex(directoryOrIndex)
  if (!index) return [{ type: 'text', text: source }]

  const { norm, normToOrig } = normalizeWithOffsets(source)
  const segments = []
  let lastOrigPos = 0

  index.pattern.lastIndex = 0
  let match = index.pattern.exec(norm)
  while (match) {
    const prefixLen = match[1].length
    const matchedAlias = match[2]
    const atNormStart = match.index + prefixLen
    const mentionNormEnd = atNormStart + 1 + matchedAlias.length

    const origStart = normToOrig[atNormStart]
    const origEnd = normToOrig[mentionNormEnd] ?? source.length
    const target = index.aliasToEntry.get(matchedAlias.toLowerCase())

    if (target) {
      if (origStart > lastOrigPos) {
        segments.push({ type: 'text', text: source.slice(lastOrigPos, origStart) })
      }
      segments.push({
        type: 'mention',
        raw: source.slice(origStart, origEnd),
        target,
      })
      lastOrigPos = origEnd
    }

    match = index.pattern.exec(norm)
  }

  if (lastOrigPos < source.length) {
    segments.push({ type: 'text', text: source.slice(lastOrigPos) })
  }

  return segments.length ? segments : [{ type: 'text', text: source }]
}

/**
 * Detecta si el cursor dentro de un textarea está escribiendo una mención `@...`.
 * Devuelve `{ start, end, query }` o `null`.
 */
export function findActiveMentionQuery(text, cursorPos) {
  const source = String(text || '')
  const pos = Number.isFinite(cursorPos) ? Math.max(0, Math.min(cursorPos, source.length)) : source.length
  const before = source.slice(0, pos)
  const atIndex = before.lastIndexOf('@')
  if (atIndex < 0) return null

  // El carácter anterior al '@' no puede ser letra/número (para no disparar en emails)
  if (atIndex > 0 && /[\p{L}\p{N}_]/u.test(before[atIndex - 1])) {
    return null
  }

  const query = before.slice(atIndex + 1)
  // Cortar si ya hay saltos de línea, signos de cierre o más de 2 espacios
  if (/[\n\r,.;:!?()[\]{}]/.test(query)) return null
  if (query.length > 36) return null
  if ((query.match(/\s/g) || []).length > 2) return null

  return { start: atIndex, end: pos, query }
}

/**
 * Filtra personajes del directorio para el menú de autocompletado `@`.
 */
export function filterMentionCandidates(directory = [], query = '', limit = 7) {
  const q = normalizeText(query)
  const list = Array.isArray(directory) ? directory : []
  if (!q) return list.slice(0, limit)
  return list
    .filter((entry) => {
      const hay = normalizeText(`${entry.name || ''} ${entry.class_name || ''} ${entry.race || ''}`)
      return hay.includes(q)
    })
    .sort((a, b) => {
      const aStarts = normalizeText(a.name).startsWith(q) ? 1 : 0
      const bStarts = normalizeText(b.name).startsWith(q) ? 1 : 0
      if (aStarts !== bStarts) return bStarts - aStarts
      return Number(Boolean(b.book_id)) - Number(Boolean(a.book_id)) || (b.level || 0) - (a.level || 0)
    })
    .slice(0, limit)
}

/**
 * Extrae todos los personajes únicos mencionados en la portada y capítulos de un libro.
 */
export function extractMentionedCharacters(character, chapters = [], directory = []) {
  const index = buildMentionIndex(directory)
  if (!index) return []

  const selfKey = normalizeText(character?.name || '')
  const seen = new Map()

  const scan = (str) => {
    for (const seg of parseBookMentions(str, index)) {
      if (seg.type === 'mention' && seg.target) {
        const key = seg.target.name_key || normalizeText(seg.target.name)
        if (key && key !== selfKey && !seen.has(key)) {
          seen.set(key, seg.target)
        }
      }
    }
  }

  if (character?.summary) scan(character.summary)
  for (const ch of chapters || []) {
    if (ch?.content) scan(ch.content)
    if (ch?.image_caption) scan(ch.image_caption)
  }

  return [...seen.values()]
}
