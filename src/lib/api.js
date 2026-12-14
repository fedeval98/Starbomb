export class ApiError extends Error {
  constructor(message, status) {
    super(message)
    this.status = status
  }
}

const STORAGE_PREFIX = 'starbomb_api_cache_v2:'
const memoryCache = new Map()
const inFlight = new Map()

function getCacheTtlMs(path) {
  if (path.startsWith('/api/professions/prices')) return 15 * 60 * 1000
  if (path.startsWith('/api/addons')) return 15 * 60 * 1000
  if (path.startsWith('/api/gallery')) return 5 * 60 * 1000
  if (path.startsWith('/api/discord-logs')) return 3 * 60 * 1000
  if (path.startsWith('/api/profiles')) return 3 * 60 * 1000
  if (path.startsWith('/api/members')) return 2 * 60 * 1000
  if (path.startsWith('/api/achievements')) return 2 * 60 * 1000
  if (path.startsWith('/api/mentions')) return 3 * 60 * 1000
  if (path.startsWith('/api/characters/')) return 3 * 60 * 1000
  if (path.startsWith('/api/books') && !path.includes('mine=1')) return 2 * 60 * 1000
  return 0
}

function safeClone(value) {
  if (typeof structuredClone === 'function') {
    try {
      return structuredClone(value)
    } catch {
      return value
    }
  }
  return value
}

function readCachedEntry(key) {
  if (memoryCache.has(key)) return memoryCache.get(key)
  try {
    if (typeof sessionStorage === 'undefined') return null
    const raw = sessionStorage.getItem(STORAGE_PREFIX + key)
    if (!raw) return null
    const parsed = JSON.parse(raw)
    if (parsed && typeof parsed === 'object' && 'data' in parsed) {
      memoryCache.set(key, parsed)
      return parsed
    }
  } catch {
    // Ignorar errores de almacenamiento (modo privado / cuota)
  }
  return null
}

function writeCachedEntry(key, entry) {
  memoryCache.set(key, entry)
  try {
    if (typeof sessionStorage === 'undefined') return
    sessionStorage.setItem(STORAGE_PREFIX + key, JSON.stringify(entry))
  } catch {
    // Si sessionStorage está lleno o bloqueado, sigue funcionando el cache en memoria
  }
}

function deleteCacheByPrefix(prefix) {
  for (const key of Array.from(memoryCache.keys())) {
    if (!prefix || key.startsWith(prefix)) {
      memoryCache.delete(key)
    }
  }
  try {
    if (typeof sessionStorage === 'undefined') return
    const toRemove = []
    for (let i = 0; i < sessionStorage.length; i++) {
      const storageKey = sessionStorage.key(i)
      if (!storageKey || !storageKey.startsWith(STORAGE_PREFIX)) continue
      const apiKey = storageKey.slice(STORAGE_PREFIX.length)
      if (!prefix || apiKey.startsWith(prefix)) {
        toRemove.push(storageKey)
      }
    }
    for (const k of toRemove) sessionStorage.removeItem(k)
  } catch {
    // Ignorar errores de almacenamiento
  }
}

export function clearApiCache(prefix = '') {
  deleteCacheByPrefix(prefix)
}

function invalidateForMutation(path) {
  if (path.startsWith('/api/auth/')) {
    deleteCacheByPrefix('')
    return
  }
  if (
    path.startsWith('/api/books') ||
    path.startsWith('/api/characters') ||
    path.startsWith('/api/chapters')
  ) {
    deleteCacheByPrefix('/api/books')
    deleteCacheByPrefix('/api/mentions')
    deleteCacheByPrefix('/api/members')
    deleteCacheByPrefix('/api/achievements')
    deleteCacheByPrefix('/api/characters/')
    return
  }
  if (path.startsWith('/api/gallery')) {
    deleteCacheByPrefix('/api/gallery')
    deleteCacheByPrefix('/api/dungeons/ranking')
    return
  }
  if (path.startsWith('/api/board')) {
    deleteCacheByPrefix('/api/board')
    return
  }
  if (path.startsWith('/api/addons')) {
    deleteCacheByPrefix('/api/addons')
    deleteCacheByPrefix('/api/achievements')
    return
  }
  if (path.startsWith('/api/achievements')) {
    deleteCacheByPrefix('/api/achievements')
    deleteCacheByPrefix('/api/discord-logs')
    return
  }
  if (
    path.startsWith('/api/discord-logs') ||
    path.startsWith('/api/profiles') ||
    path.startsWith('/api/members')
  ) {
    deleteCacheByPrefix('/api/discord-logs')
    deleteCacheByPrefix('/api/profiles')
    deleteCacheByPrefix('/api/members')
    deleteCacheByPrefix('/api/achievements')
    deleteCacheByPrefix('/api/characters/')
    deleteCacheByPrefix('/api/books')
    return
  }
  if (path.startsWith('/api/admin/users')) {
    deleteCacheByPrefix('/api/members')
    deleteCacheByPrefix('/api/achievements')
    deleteCacheByPrefix('/api/characters/')
    deleteCacheByPrefix('/api/books')
    return
  }
  if (path.startsWith('/api/professions')) {
    deleteCacheByPrefix('/api/professions')
  }
}

export async function apiFetch(path, options = {}) {
  const { body, headers = {}, force = false, ...rest } = options
  const method = String(rest.method || 'GET').toUpperCase()
  const isGet = method === 'GET'
  const ttlMs = isGet ? getCacheTtlMs(path) : 0

  if (isGet && ttlMs > 0) {
    const cached = readCachedEntry(path)
    if (!force && cached && cached.expiresAt > Date.now()) {
      return safeClone(cached.data)
    }

    if (!force && inFlight.has(path)) {
      return inFlight.get(path).then((d) => safeClone(d))
    }

    const reqHeaders = { ...headers }
    if (!force && cached?.etag) {
      reqHeaders['If-None-Match'] = cached.etag
    }

    const promise = (async () => {
      const response = await fetch(path, {
        credentials: 'include',
        cache: 'no-cache',
        ...rest,
        method: 'GET',
        headers: reqHeaders,
      })

      if (response.status === 304 && cached) {
        const refreshed = {
          ...cached,
          expiresAt: Date.now() + ttlMs,
        }
        writeCachedEntry(path, refreshed)
        return refreshed.data
      }

      const data = await response.json().catch(() => null)
      if (!response.ok) {
        throw new ApiError(data?.error || `Error de servidor (${response.status})`, response.status)
      }

      const etag = response.headers.get('ETag') || ''
      writeCachedEntry(path, {
        data,
        etag,
        expiresAt: Date.now() + ttlMs,
      })
      return data
    })()

    inFlight.set(path, promise)
    try {
      const result = await promise
      return safeClone(result)
    } finally {
      inFlight.delete(path)
    }
  }

  const isFormData = typeof FormData !== 'undefined' && body instanceof FormData

  const response = await fetch(path, {
    credentials: 'include',
    ...rest,
    method,
    headers: isFormData
      ? headers
      : {
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...headers,
        },
    body: body !== undefined ? (isFormData ? body : JSON.stringify(body)) : undefined,
  })

  const data = await response.json().catch(() => null)
  if (!response.ok) {
    throw new ApiError(data?.error || `Error de servidor (${response.status})`, response.status)
  }

  if (!isGet) {
    invalidateForMutation(path)
  }

  return data
}

export async function uploadImage(file, scope = 'book') {
  const formData = new FormData()
  formData.append('file', file)
  formData.append('scope', scope)
  return apiFetch('/api/media/upload', {
    method: 'POST',
    body: formData,
  })
}
