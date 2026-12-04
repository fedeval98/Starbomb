export const BOOK_SKINS = [
  {
    id: 'pergamino',
    name: 'Pergamino Real',
    short: 'Pergamino',
    description: 'Papel envejecido, tinta sepia y encuadernación clásica de Ventormenta.',
    swatch: 'radial-gradient(circle at 30% 30%, #fbf3df, #c9a66b)',
    ring: '#d4af37',
    cssClass: 'book-skin-pergamino',
  },
  {
    id: 'arcano',
    name: 'Grimorio Arcano',
    short: 'Arcano',
    description: 'Tomo del Kirin Tor con matices índigo y runas doradas.',
    swatch: 'radial-gradient(circle at 30% 30%, #8b68f0, #1a1442)',
    ring: '#9d7bff',
    cssClass: 'book-skin-arcano',
  },
  {
    id: 'starbomb',
    name: 'Edición Starbomb',
    short: 'Starbomb',
    description: 'Cobalto real, estrellas doradas y chispa magenta oficial de la guild.',
    swatch: 'linear-gradient(135deg, #0f55c8 0%, #0b144a 52%, #e80088 100%)',
    ring: '#fce136',
    cssClass: 'book-skin-starbomb',
  },
  {
    id: 'sombrio',
    name: 'Tomo Sombrío',
    short: 'Sombrío',
    description: 'Cuero nocturno y sellos carmesí para relatos oscuros o de vigilia.',
    swatch: 'radial-gradient(circle at 30% 30%, #7d2438, #120d14)',
    ring: '#d45572',
    cssClass: 'book-skin-sombrio',
  },
  {
    id: 'bosque',
    name: 'Cuaderno del Bosque',
    short: 'Bosque',
    description: 'Verde esmeralda, cuero curado y notas de expedición salvaje.',
    swatch: 'radial-gradient(circle at 30% 30%, #589c6c, #0f1c14)',
    ring: '#69b880',
    cssClass: 'book-skin-bosque',
  },
  {
    id: 'polar',
    name: 'Crónica Polar',
    short: 'Polar',
    description: 'Nieve de Forjaz, hielo celeste y tinta azul glaciar para corazones #TeamFrío.',
    swatch: 'radial-gradient(circle at 28% 28%, #f4fbff, #a9dcf6 55%, #3b7ea8 100%)',
    ring: '#8cd8ff',
    cssClass: 'book-skin-polar',
  },
]

export function getBookSkin(id) {
  return BOOK_SKINS.find((s) => s.id === id) || BOOK_SKINS[0]
}

export const BOOK_FORMATS = [
  {
    id: 'directo',
    name: 'Capítulo directo',
    short: 'Directo',
    description: 'Capítulos clásicos corridos (ej: Capítulo I — El Puño de Verigan).',
  },
  {
    id: 'diario',
    name: 'Capítulo + Día (subtítulo)',
    short: 'Capítulo + Día',
    description: 'Formato diario: cada capítulo admite un Día como subtítulo y días destacados dentro del relato.',
  },
]

export function getBookFormat(id) {
  return BOOK_FORMATS.find((f) => f.id === id) || BOOK_FORMATS[0]
}

// Razas de la Alianza en World of Warcraft: Forever y sus clases válidas
export const ALLIANCE_RACE_CLASSES = {
  Humano: ['Guerrero', 'Paladín', 'Cazador', 'Pícaro', 'Sacerdote', 'Mago', 'Brujo'],
  Enano: ['Guerrero', 'Paladín', 'Cazador', 'Pícaro', 'Sacerdote', 'Chamán'],
  'Elfo de la Noche': ['Guerrero', 'Cazador', 'Pícaro', 'Sacerdote', 'Druida'],
  Gnomo: ['Guerrero', 'Pícaro', 'Sacerdote', 'Mago', 'Brujo'],
  'Skyborne (Cielonato)': ['Guerrero', 'Cazador', 'Pícaro', 'Druida', 'Mago'],
}

export const WOW_RACES = Object.keys(ALLIANCE_RACE_CLASSES)

export const WOW_CLASSES = [
  'Guerrero',
  'Paladín',
  'Cazador',
  'Pícaro',
  'Sacerdote',
  'Chamán',
  'Mago',
  'Brujo',
  'Druida',
]

export function getClassesForRace(race) {
  return ALLIANCE_RACE_CLASSES[race] || ALLIANCE_RACE_CLASSES.Humano
}

export function matchAllianceRaceClass(rawRace = '', rawClass = '') {
  const norm = (s) =>
    String(s || '')
      .trim()
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')

  const r = norm(rawRace)
  let race = 'Humano'
  if (r.includes('enano') || r.includes('enana') || r.includes('dwarf')) race = 'Enano'
  else if (r.includes('noche') || r.includes('night')) race = 'Elfo de la Noche'
  else if (r.includes('gnom')) race = 'Gnomo'
  else if (r.includes('skyborne') || r.includes('cielonato')) race = 'Skyborne (Cielonato)'
  else if (r.includes('human')) race = 'Humano'

  const c = norm(rawClass)
  let className = ''
  if (c.includes('guerrer') || c.includes('warrior')) className = 'Guerrero'
  else if (c.includes('palad')) className = 'Paladín'
  else if (c.includes('cazador') || c.includes('hunter')) className = 'Cazador'
  else if (c.includes('picar') || c.includes('rogue')) className = 'Pícaro'
  else if (c.includes('sacerdot') || c.includes('priest')) className = 'Sacerdote'
  else if (c.includes('chaman') || c.includes('shaman')) className = 'Chamán'
  else if (c.includes('mag')) className = 'Mago'
  else if (c.includes('bruj') || c.includes('warlock')) className = 'Brujo'
  else if (c.includes('druid')) className = 'Druida'

  const allowed = getClassesForRace(race)
  if (!className || !allowed.includes(className)) {
    className = allowed[0]
  }
  return { race, class_name: className }
}

export const LOG_CATEGORIES = [
  { id: 'all', label: 'Todos' },
  { id: 'progreso', label: 'Progreso WoW' },
  { id: 'equipo', label: 'Equipo' },
  { id: 'taberna', label: 'Taberna' },
  { id: 'expedicion', label: 'Expediciones' },
  { id: 'lore', label: 'Lore y Libros' },
  { id: 'combate', label: 'Combate' },
]

export function getCategoryLabel(id) {
  return LOG_CATEGORIES.find((c) => c.id === id)?.label || 'Crónica'
}

export const ADDON_CATEGORIES = [
  'Mapas y Navegación',
  'Combate y Bandas',
  'Mazmorras y Botín',
  'Interfaz y Utilidad',
  'Economía y Subastas',
  'Profesiones y Recolección',
  'Equipo y Progresión',
  'Chat y Comunicación',
  'Rol e Inmersión',
]

export function formatRelativeDate(iso) {
  if (!iso) return ''
  const date = new Date(iso)
  const diffMs = Date.now() - date.getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return 'Hace instantes'
  if (mins < 60) return `Hace ${mins} min`
  const hours = Math.floor(mins / 60)
  if (hours < 24) return `Hace ${hours} h`
  const days = Math.floor(hours / 24)
  if (days < 7) return `Hace ${days} d`
  return date.toLocaleDateString('es-AR', { day: '2-digit', month: 'short', year: 'numeric' })
}
