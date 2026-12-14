// Catálogo curado de recursos de hermandad (WoW Classic / Forever) para el Tablón de Anuncios
// Incluye menas, barras, piedras, telas, cueros, hierbas, polvos/esencias de encantamiento y cocina.
// Los precios base están en cobre y se sobreescriben automáticamente cuando existen precios de Subasta en D1.

export const GUILD_DISCOUNT_RATE = 0.5 // 50% de descuento de Hermandad para envíos Contra Reembolso (C.O.D.)
export const BOARD_DURATION_OPTIONS = [24, 48, 72]
export const EVENT_GROUP_CAPS = { tank: 1, healer: 1, dps: 3 }

export const BOARD_ITEMS = [
  // Minería — Menas
  { id: 2770, name: 'Mena de cobre', category: 'Minería', defaultPrice: 180 },
  { id: 2771, name: 'Mena de estaño', category: 'Minería', defaultPrice: 340 },
  { id: 2772, name: 'Mena de hierro', category: 'Minería', defaultPrice: 920 },
  { id: 2775, name: 'Mena de plata', category: 'Minería', defaultPrice: 1450 },
  { id: 2776, name: 'Mena de oro', category: 'Minería', defaultPrice: 2100 },
  { id: 3858, name: 'Mena de mitril', category: 'Minería', defaultPrice: 1550 },
  { id: 7911, name: 'Mena de veraplata', category: 'Minería', defaultPrice: 2800 },
  { id: 10620, name: 'Mena de torio', category: 'Minería', defaultPrice: 2550 },

  // Minería / Herrería — Barras y Piedras
  { id: 2840, name: 'Barra de cobre', category: 'Herrería', defaultPrice: 260 },
  { id: 3576, name: 'Barra de estaño', category: 'Herrería', defaultPrice: 440 },
  { id: 2841, name: 'Barra de bronce', category: 'Herrería', defaultPrice: 640 },
  { id: 2842, name: 'Barra de plata', category: 'Herrería', defaultPrice: 1850 },
  { id: 3575, name: 'Barra de hierro', category: 'Herrería', defaultPrice: 1100 },
  { id: 3577, name: 'Barra de oro', category: 'Herrería', defaultPrice: 2450 },
  { id: 3859, name: 'Barra de acero', category: 'Herrería', defaultPrice: 1900 },
  { id: 3860, name: 'Barra de mitril', category: 'Herrería', defaultPrice: 1750 },
  { id: 6037, name: 'Barra de veraplata', category: 'Herrería', defaultPrice: 3200 },
  { id: 12359, name: 'Barra de torio', category: 'Herrería', defaultPrice: 2900 },
  { id: 2835, name: 'Piedra áspera', category: 'Minería', defaultPrice: 110 },
  { id: 2836, name: 'Piedra burda', category: 'Minería', defaultPrice: 220 },
  { id: 2838, name: 'Piedra pesada', category: 'Minería', defaultPrice: 540 },
  { id: 7912, name: 'Piedra sólida', category: 'Minería', defaultPrice: 980 },
  { id: 12365, name: 'Piedra densa', category: 'Minería', defaultPrice: 1100 },
  { id: 774, name: 'Malaquita', category: 'Gemas', defaultPrice: 450 },
  { id: 1210, name: 'Gema de las sombras', category: 'Gemas', defaultPrice: 750 },

  // Telas (Sastrería / Primeros Auxilios)
  { id: 2589, name: 'Paño de lino', category: 'Telas', defaultPrice: 140 },
  { id: 2996, name: 'Madeja de paño de lino', category: 'Telas', defaultPrice: 310 },
  { id: 2592, name: 'Paño de lana', category: 'Telas', defaultPrice: 360 },
  { id: 2997, name: 'Madeja de paño de lana', category: 'Telas', defaultPrice: 1120 },
  { id: 4306, name: 'Paño de seda', category: 'Telas', defaultPrice: 480 },
  { id: 4305, name: 'Madeja de paño de seda', category: 'Telas', defaultPrice: 1950 },
  { id: 4338, name: 'Paño de tejido mágico', category: 'Telas', defaultPrice: 820 },
  { id: 4339, name: 'Madeja de paño de tejido mágico', category: 'Telas', defaultPrice: 4100 },
  { id: 14047, name: 'Paño rúnico', category: 'Telas', defaultPrice: 1450 },
  { id: 14048, name: 'Madeja de paño rúnico', category: 'Telas', defaultPrice: 7300 },

  // Cueros (Desuello / Peletería)
  { id: 2934, name: 'Retal de cuero estropeado', category: 'Cueros', defaultPrice: 95 },
  { id: 2318, name: 'Cuero ligero', category: 'Cueros', defaultPrice: 260 },
  { id: 2319, name: 'Cuero mediano', category: 'Cueros', defaultPrice: 540 },
  { id: 4234, name: 'Cuero pesado', category: 'Cueros', defaultPrice: 920 },
  { id: 4304, name: 'Cuero grueso', category: 'Cueros', defaultPrice: 1550 },
  { id: 8170, name: 'Cuero basto', category: 'Cueros', defaultPrice: 2650 },
  { id: 4232, name: 'Pellejo mediano', category: 'Cueros', defaultPrice: 1200 },
  { id: 4235, name: 'Pellejo pesado', category: 'Cueros', defaultPrice: 2400 },

  // Hierbas (Herboristería / Alquimia)
  { id: 2447, name: 'Flor de paz', category: 'Hierbas', defaultPrice: 180 },
  { id: 765, name: 'Hojaplata', category: 'Hierbas', defaultPrice: 170 },
  { id: 2449, name: 'Raíz de tierra', category: 'Hierbas', defaultPrice: 260 },
  { id: 785, name: 'Marregal', category: 'Hierbas', defaultPrice: 380 },
  { id: 2450, name: 'Brezospina', category: 'Hierbas', defaultPrice: 450 },
  { id: 2453, name: 'Hierba cardenal', category: 'Hierbas', defaultPrice: 520 },
  { id: 3820, name: 'Alga estranguladora', category: 'Hierbas', defaultPrice: 750 },
  { id: 3355, name: 'Acero salvaje', category: 'Hierbas', defaultPrice: 680 },
  { id: 3356, name: 'Sangrerregia', category: 'Hierbas', defaultPrice: 620 },
  { id: 3357, name: 'Raíz de vida', category: 'Hierbas', defaultPrice: 820 },
  { id: 3821, name: 'Espina de oro', category: 'Hierbas', defaultPrice: 950 },
  { id: 3358, name: 'Mostacho de Khadgar', category: 'Hierbas', defaultPrice: 880 },
  { id: 8831, name: 'Loto cárdeno', category: 'Hierbas', defaultPrice: 1150 },
  { id: 8838, name: 'Solea', category: 'Hierbas', defaultPrice: 1350 },
  { id: 8839, name: 'Carolina', category: 'Hierbas', defaultPrice: 1600 },
  { id: 8846, name: 'Gromsanguina', category: 'Hierbas', defaultPrice: 2200 },
  { id: 13463, name: 'Sansam dorado', category: 'Hierbas', defaultPrice: 1450 },
  { id: 13464, name: 'Hojasueño', category: 'Hierbas', defaultPrice: 2600 },
  { id: 13465, name: 'Salviargenta de montaña', category: 'Hierbas', defaultPrice: 3100 },

  // Polvos y Esencias (Encantamiento)
  { id: 10940, name: 'Polvo extraño', category: 'Encantamiento', defaultPrice: 420 },
  { id: 10938, name: 'Esencia mágica inferior', category: 'Encantamiento', defaultPrice: 1100 },
  { id: 10939, name: 'Esencia mágica superior', category: 'Encantamiento', defaultPrice: 2900 },
  { id: 11083, name: 'Polvo de alma', category: 'Encantamiento', defaultPrice: 980 },
  { id: 10998, name: 'Esencia astral inferior', category: 'Encantamiento', defaultPrice: 1950 },
  { id: 11137, name: 'Polvo de visión', category: 'Encantamiento', defaultPrice: 1450 },
  { id: 11134, name: 'Esencia mística inferior', category: 'Encantamiento', defaultPrice: 2600 },
  { id: 11176, name: 'Polvo de sueño', category: 'Encantamiento', defaultPrice: 2250 },
  { id: 11174, name: 'Esencia abisal inferior', category: 'Encantamiento', defaultPrice: 3600 },
  { id: 16204, name: 'Polvo de ilusión', category: 'Encantamiento', defaultPrice: 3100 },
  { id: 16203, name: 'Esencia eterna superior', category: 'Encantamiento', defaultPrice: 12500 },

  // Cocina y Pesca
  { id: 2672, name: 'Carne de lobo fibrosa', category: 'Cocina', defaultPrice: 120 },
  { id: 769, name: 'Trozo de carne de jabalí', category: 'Cocina', defaultPrice: 130 },
  { id: 2677, name: 'Costillas de jabalí', category: 'Cocina', defaultPrice: 240 },
  { id: 2251, name: 'Pata de araña pegajosa', category: 'Cocina', defaultPrice: 310 },
  { id: 3712, name: 'Carne de tortuga', category: 'Cocina', defaultPrice: 480 },
  { id: 3730, name: 'Carne de oso grande', category: 'Cocina', defaultPrice: 640 },
  { id: 12203, name: 'Carne de ave rapaz', category: 'Cocina', defaultPrice: 720 },
  { id: 12208, name: 'Carne de lobo tierna', category: 'Cocina', defaultPrice: 1100 },
  { id: 6291, name: 'Pececito luminoso crudo', category: 'Pesca', defaultPrice: 90 },
  { id: 6289, name: 'Pargo fangoso boquilargo crudo', category: 'Pesca', defaultPrice: 140 },
  { id: 6308, name: 'Pez gato bigotudo crudo', category: 'Pesca', defaultPrice: 210 },
  { id: 8365, name: 'Trucha cabeza de mitril cruda', category: 'Pesca', defaultPrice: 380 },
  { id: 13759, name: 'Pargo aleta nocturna crudo', category: 'Pesca', defaultPrice: 1450 },
  { id: 13760, name: 'Salmón escama de sol crudo', category: 'Pesca', defaultPrice: 850 },
  { id: 13888, name: 'Langosta tenaza oscura', category: 'Pesca', defaultPrice: 1850 },
]

export const BOARD_ITEMS_BY_ID = Object.fromEntries(BOARD_ITEMS.map((item) => [item.id, item]))

/**
 * Calcula el precio unitario y total de Contra Reembolso (C.O.D.) con 50% de descuento de Hermandad.
 */
export function computeGuildCodPricing(unitAhCopper, quantity = 1) {
  const safeAhUnit = Math.max(0, Math.round(Number(unitAhCopper) || 0))
  const safeQty = Math.max(1, Math.floor(Number(quantity) || 1))
  const unitCodCopper = safeAhUnit > 0 ? Math.max(1, Math.round(safeAhUnit * GUILD_DISCOUNT_RATE)) : 0
  const totalAhCopper = safeAhUnit * safeQty
  const totalCodCopper = unitCodCopper * safeQty
  const savedCopper = Math.max(0, totalAhCopper - totalCodCopper)
  return {
    unitAhCopper: safeAhUnit,
    unitCodCopper,
    totalAhCopper,
    totalCodCopper,
    savedCopper,
  }
}

/**
 * Formatea el tiempo restante hasta la expiración de un anuncio o cierre de evento.
 */
export function formatTimeRemaining(expiresAtIso, nowMs = Date.now()) {
  if (!expiresAtIso) return ''
  const diffMs = new Date(expiresAtIso).getTime() - nowMs
  if (!Number.isFinite(diffMs) || diffMs <= 0) return 'Cerrado'
  const totalMin = Math.floor(diffMs / 60000)
  const days = Math.floor(totalMin / (60 * 24))
  const hours = Math.floor((totalMin % (60 * 24)) / 60)
  const mins = totalMin % 60
  if (days >= 1) return `${days}d ${hours}h`
  if (hours >= 1) return `${hours}h ${String(mins).padStart(2, '0')}m`
  if (mins >= 1) return `${mins}m`
  return '< 1m'
}

/**
 * Construye los grupos de un evento respetando cupo estricto 1 Tank · 1 Healer · 3 DPS.
 * También calcula qué grupos tienen cupo disponible para un rol dado (creando un grupo nuevo si todos están llenos).
 */
export function buildEventGroups(signups = [], targetRole = 'dps', excludeUserId = '') {
  const list = Array.isArray(signups) ? signups : []
  const maxExisting = list.reduce((acc, s) => Math.max(acc, Number(s.group_number || 1)), 1)
  const groups = []

  for (let g = 1; g <= maxExisting; g += 1) {
    const members = list.filter((s) => Number(s.group_number || 1) === g)
    const tanks = members.filter((s) => s.role === 'tank')
    const healers = members.filter((s) => s.role === 'healer')
    const dps = members.filter((s) => s.role === 'dps')
    groups.push({
      groupNumber: g,
      members,
      tanks,
      healers,
      dps,
      total: members.length,
      maxTotal: EVENT_GROUP_CAPS.tank + EVENT_GROUP_CAPS.healer + EVENT_GROUP_CAPS.dps,
    })
  }

  const safeRole = EVENT_GROUP_CAPS[targetRole] ? targetRole : 'dps'
  const roleCap = EVENT_GROUP_CAPS[safeRole]
  const selectableGroups = groups.map((grp) => {
    const taken = grp.members.filter(
      (s) => s.role === safeRole && (!excludeUserId || s.user_id !== excludeUserId),
    ).length
    return {
      groupNumber: grp.groupNumber,
      taken,
      cap: roleCap,
      hasSlot: taken < roleCap,
      isNew: false,
      total: grp.total,
    }
  })

  // Si todos los grupos existentes tienen ese rol lleno, ofrecer automáticamente un nuevo grupo
  if (!selectableGroups.some((g) => g.hasSlot)) {
    selectableGroups.push({
      groupNumber: maxExisting + 1,
      taken: 0,
      cap: roleCap,
      hasSlot: true,
      isNew: true,
      total: 0,
    })
  }

  return { groups, selectableGroups }
}

/**
 * Construye los timestamps ISO UTC exactos para un evento a partir de la fecha/hora local del creador:
 * - eventAtIso: momento exacto del evento en UTC
 * - expiresAtIso: cierre automático a las 00:00 hs del día siguiente (en hora local del creador)
 */
export function buildLocalEventTimestamps(dateStr, timeStr = '22:00') {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return null
  const year = Number(m[1])
  const month = Number(m[2])
  const day = Number(m[3])

  const tm = String(timeStr || '').match(/^(\d{2}):(\d{2})$/)
  const hours = tm ? Number(tm[1]) : 0
  const minutes = tm ? Number(tm[2]) : 0

  const eventLocal = new Date(year, month - 1, day, hours, minutes, 0, 0)
  const closeLocal = new Date(year, month - 1, day + 1, 0, 0, 0, 0)
  if (!Number.isFinite(eventLocal.getTime()) || !Number.isFinite(closeLocal.getTime())) {
    return null
  }
  return {
    eventAtIso: eventLocal.toISOString(),
    expiresAtIso: closeLocal.toISOString(),
  }
}

/**
 * Formatea un timestamp ISO UTC de evento a la hora local automática del usuario que lo ve.
 * Ej: alguien en España (UTC+1) crea un evento 18:00 -> en Argentina (UTC-3) se muestra 14:00 hs.
 */
export function formatLocalEventDateTime(isoString, fallbackLabel = '', timeZone = undefined) {
  const raw = String(isoString || '').trim()
  if (!raw || !raw.endsWith('Z')) {
    return fallbackLabel || raw
  }
  const date = new Date(raw)
  if (!Number.isFinite(date.getTime())) {
    return fallbackLabel || raw
  }
  try {
    const parts = new Intl.DateTimeFormat('es-AR', {
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
      ...(timeZone ? { timeZone } : {}),
    }).formatToParts(date)
    const get = (type) => parts.find((p) => p.type === type)?.value || ''
    const day = get('day')
    const month = get('month')
    const hour = get('hour')
    const minute = get('minute')
    if (day && month && hour && minute) {
      return `${day}/${month} · ${hour}:${minute} hs`
    }
  } catch {
    // Fallback al label guardado si Intl falla
  }
  return fallbackLabel || raw
}

export const EVENT_CATEGORIES = [
  { id: 'MAZMORRA', label: 'MAZMORRA' },
  { id: 'INICIACION', label: 'INICIACIÓN' },
  { id: 'ROL', label: 'ROL' },
  { id: 'REUNION', label: 'REUNIÓN' },
  { id: 'RAID', label: 'RAID' },
]

export const WOW_CLASSIC_DUNGEONS = [
  { id: 'rfc', name: 'Sima Ígnea', minLevel: 13, levelRange: '13–18' },
  { id: 'wf-thanes', name: 'Salón de los Feudales', minLevel: 13, levelRange: '13–18', forever: true },
  { id: 'dm', name: 'Las Minas de la Muerte', minLevel: 15, levelRange: '15–21' },
  { id: 'wc', name: 'Cuevas de los Lamentos', minLevel: 15, levelRange: '15–25' },
  { id: 'wf-lordaeron', name: 'Ruinas de Lordaeron', minLevel: 15, levelRange: '15–20', forever: true },
  { id: 'sfk', name: 'Castillo de Colmillo Oscuro', minLevel: 18, levelRange: '18–26' },
  { id: 'bfd', name: 'Cavernas de Brazanegra', minLevel: 20, levelRange: '20–30' },
  { id: 'stock', name: 'Las Mazmorras de Ventormenta', minLevel: 22, levelRange: '22–30' },
  { id: 'gnomer', name: 'Gnomeregan', minLevel: 24, levelRange: '24–34' },
  { id: 'rfk', name: 'Horado Rajacieno', minLevel: 25, levelRange: '25–35' },
  { id: 'sm-gy', name: 'Monasterio Escarlata — Cementerio', minLevel: 26, levelRange: '26–36' },
  { id: 'wf-wetlands', name: 'Excavación: Los Humedales', minLevel: 26, levelRange: '26–34', forever: true },
  { id: 'wf-dalaran', name: 'Ciudad de Dalaran', minLevel: 28, levelRange: '28–33', forever: true },
  { id: 'sm-lib', name: 'Monasterio Escarlata — Biblioteca', minLevel: 29, levelRange: '29–39' },
  { id: 'sm-arm', name: 'Monasterio Escarlata — Armería', minLevel: 32, levelRange: '32–42' },
  { id: 'sm-cath', name: 'Monasterio Escarlata — Catedral', minLevel: 35, levelRange: '35–45' },
  { id: 'rfd', name: 'Zahúrda Rajacieno', minLevel: 35, levelRange: '35–45' },
  { id: 'ulda', name: 'Uldaman', minLevel: 35, levelRange: '35–45' },
  { id: 'wf-drowned', name: 'La Ciudad Sumergida', minLevel: 35, levelRange: '35–40', forever: true },
  { id: 'wf-kroldok', name: "Bastión Krol'dok", minLevel: 40, levelRange: '40–48', forever: true },
  { id: 'zf', name: "Zul'Farrak", minLevel: 42, levelRange: '42–50' },
  { id: 'mara', name: 'Maraudon', minLevel: 45, levelRange: '45–55' },
  { id: 'st', name: "Templo de Atal'Hakkar (Templo Sumergido)", minLevel: 45, levelRange: '45–55' },
  { id: 'brd', name: 'Profundidades de Roca Negra', minLevel: 48, levelRange: '48–60' },
  { id: 'wf-alcaz', name: 'Prisión de Alcaz', minLevel: 48, levelRange: '48–53', forever: true },
  { id: 'lbrs', name: 'Cumbre de Roca Negra Inferior (LBRS)', minLevel: 55, levelRange: '55–60' },
  { id: 'ubrs', name: 'Cumbre de Roca Negra Superior (UBRS)', minLevel: 55, levelRange: '55–60' },
  { id: 'dme', name: 'La Masacre — Este', minLevel: 55, levelRange: '55–60' },
  { id: 'wf-blackmaw', name: 'Bastión Faucenegra', minLevel: 55, levelRange: '55–60', forever: true },
  { id: 'dmw', name: 'La Masacre — Oeste', minLevel: 56, levelRange: '56–60' },
  { id: 'dmn', name: 'La Masacre — Norte (Tributo)', minLevel: 56, levelRange: '56–60' },
  { id: 'scholo', name: 'Scholomance', minLevel: 56, levelRange: '56–60' },
  { id: 'strat', name: 'Stratholme', minLevel: 56, levelRange: '56–60' },
  { id: 'wf-creator', name: 'El Bancal del Creador', minLevel: 58, levelRange: '58–60', forever: true },
]

export const WOW_CLASSIC_RAIDS = [
  { id: 'ony', name: 'Guarida de Onyxia', minLevel: 60, levelRange: '60 · 40j' },
  { id: 'mc', name: 'Núcleo de Magma', minLevel: 60, levelRange: '60 · 40j' },
  { id: 'zg', name: "Zul'Gurub", minLevel: 60, levelRange: '60 · 20j' },
  { id: 'bwl', name: 'Guarida de Alanegra', minLevel: 60, levelRange: '60 · 40j' },
  { id: 'aq20', name: "Ruinas de Ahn'Qiraj (AQ20)", minLevel: 60, levelRange: '60 · 20j' },
  { id: 'aq40', name: "Templo de Ahn'Qiraj (AQ40)", minLevel: 60, levelRange: '60 · 40j' },
  { id: 'naxx', name: 'Naxxramas', minLevel: 60, levelRange: '60 · 40j' },
]

export function parseEventCategoryTitle(rawTitle = '') {
  const trimmed = String(rawTitle || '').trim()
  const match = trimmed.match(/^\[([A-ZÁÉÍÓÚÑ]+)\]\s*(.*)$/i)
  if (!match) return { category: '', title: trimmed }
  const normCat = match[1]
    .toUpperCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  const valid = EVENT_CATEGORIES.find((c) => c.id === normCat)
  if (!valid) return { category: '', title: trimmed }
  return { category: valid.id, title: match[2].trim() }
}

export function formatEventCategoryTitle(category, title) {
  const cleanTitle = String(title || '').trim()
  const catObj = EVENT_CATEGORIES.find((c) => c.id === category)
  if (!catObj) return cleanTitle
  const stripped = parseEventCategoryTitle(cleanTitle).title || cleanTitle
  return `[${catObj.id}] ${stripped}`.slice(0, 100)
}

export function applyMinLevelRequirement(description = '', minLevel = 0) {
  const lvl = Number(minLevel || 0)
  if (!Number.isFinite(lvl) || lvl <= 0) return String(description || '')
  const prefix = `Nivel mínimo: ${lvl}`
  const current = String(description || '').trim()
  if (!current) return prefix
  if (/^Nivel(?:\s+m[ií]nimo)?(?:\s+requerido)?\s*:?\s*\d+/i.test(current)) {
    return current.replace(/^Nivel(?:\s+m[ií]nimo)?(?:\s+requerido)?\s*:?\s*\d+/i, prefix)
  }
  return `${prefix}\n${current}`.slice(0, 500)
}
