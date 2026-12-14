export const BASE_BOOK_SKINS = [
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
    description: 'Noche glaciar de Forjaz, escarcha celeste y lectura suave para corazones #TeamFrío.',
    swatch: 'radial-gradient(circle at 28% 28%, #56b4e9, #1b4263 58%, #0b1726 100%)',
    ring: '#67c8f8',
    cssClass: 'book-skin-polar',
  },
  {
    id: 'tostada',
    name: 'Tostada Dorada',
    short: 'Tostada',
    description: 'Miga esponjosa con alvéolos de pan artesanal, corteza crujiente y brillo de manteca tibia.',
    swatch: 'radial-gradient(circle at 46% 48%, #c96c1d 0%, #e6b872 56%, #6b3610 100%)',
    ring: '#d98a2b',
    cssClass: 'book-skin-tostada',
  },
]

export const PROFESSION_BOOK_SKINS = [
  {
    id: 'prof_alchemy',
    name: 'Alambique Áureo',
    short: 'Alquimia 300',
    description: 'Burbujas de elixir turquesa, oro filosofal y vidrio alquímico.',
    swatch: 'radial-gradient(circle at 30% 25%, #a3e635 0%, #0d9488 48%, #071d22 100%)',
    ring: '#a3e635',
    cssClass: 'book-skin-prof_alchemy',
    requiresProfession: 'alchemy',
    requiresProfessionName: 'Alquimia',
    requiresSkill: 300,
  },
  {
    id: 'prof_blacksmithing',
    name: 'Yunque de Torio',
    short: 'Herrería 300',
    description: 'Acero cepillado, remaches de forja y brasas ardientes de torio.',
    swatch: 'radial-gradient(circle at 28% 28%, #f97316, #6b2412 56%, #18100e 100%)',
    ring: '#fbbf24',
    cssClass: 'book-skin-prof_blacksmithing',
    requiresProfession: 'blacksmithing',
    requiresProfessionName: 'Herrería',
    requiresSkill: 300,
  },
  {
    id: 'prof_engineering',
    name: 'Plano Gnómico',
    short: 'Ingeniería 300',
    description: 'Cianotipo cuadriculado de Gnomeregan con engranajes de latón.',
    swatch: 'radial-gradient(circle at 28% 28%, #38bdf8, #123e66 56%, #091826 100%)',
    ring: '#f5c542',
    cssClass: 'book-skin-prof_engineering',
    requiresProfession: 'engineering',
    requiresProfessionName: 'Ingeniería',
    requiresSkill: 300,
  },
  {
    id: 'prof_enchanting',
    name: 'Grimorio Rúnico',
    short: 'Encantamiento 300',
    description: 'Círculos arcanos, polvo estelar y runas violetas resplandecientes.',
    swatch: 'radial-gradient(circle at 28% 28%, #e879f9, #4c1d95 56%, #150d26 100%)',
    ring: '#d8b4fe',
    cssClass: 'book-skin-prof_enchanting',
    requiresProfession: 'enchanting',
    requiresProfessionName: 'Encantamiento',
    requiresSkill: 300,
  },
  {
    id: 'prof_tailoring',
    name: 'Telar de Paño Rúnico',
    short: 'Sastrería 300',
    description: 'Trama tejida de terciopelo índigo con pespunte en hilo de oro.',
    swatch: 'radial-gradient(circle at 28% 28%, #a5b4fc, #312e81 56%, #121428 100%)',
    ring: '#c7d2fe',
    cssClass: 'book-skin-prof_tailoring',
    requiresProfession: 'tailoring',
    requiresProfessionName: 'Sastrería',
    requiresSkill: 300,
  },
  {
    id: 'prof_leatherworking',
    name: 'Códice de Cuero Basto',
    short: 'Peletería 300',
    description: 'Cuero curado a mano con costuras de talabartero y broches de bronce.',
    swatch: 'radial-gradient(circle at 28% 28%, #d99352, #5c371d 56%, #1c130d 100%)',
    ring: '#eab676',
    cssClass: 'book-skin-prof_leatherworking',
    requiresProfession: 'leatherworking',
    requiresProfessionName: 'Peletería',
    requiresSkill: 300,
  },
  {
    id: 'prof_cooking',
    name: 'Recetario del Fogón',
    short: 'Cocina 300',
    description: 'Mantel de taberna, hojas tostadas al fogón y especias doradas.',
    swatch: 'radial-gradient(circle at 28% 28%, #fb923c, #7c2d12 56%, #20130d 100%)',
    ring: '#fcd34d',
    cssClass: 'book-skin-prof_cooking',
    requiresProfession: 'cooking',
    requiresProfessionName: 'Cocina',
    requiresSkill: 300,
  },
  {
    id: 'prof_firstaid',
    name: 'Bitácora de Campaña',
    short: 'Primeros Auxilios 300',
    description: 'Diario de médico de combate con vendaje cruzado y cruz carmesí.',
    swatch: 'radial-gradient(circle at 28% 28%, #fb7185, #5e1d2d 56%, #151a24 100%)',
    ring: '#fda4af',
    cssClass: 'book-skin-prof_firstaid',
    requiresProfession: 'firstaid',
    requiresProfessionName: 'Primeros Auxilios',
    requiresSkill: 300,
  },
  {
    id: 'prof_fishing',
    name: 'Bitácora de Alta Mar',
    short: 'Pesca 300',
    description: 'Ondas de marea abisal, espuma aguamarina y latón de brújula marina.',
    swatch: 'radial-gradient(circle at 28% 28%, #2dd4bf, #0e4f66 56%, #071926 100%)',
    ring: '#5eead4',
    cssClass: 'book-skin-prof_fishing',
    requiresProfession: 'fishing',
    requiresProfessionName: 'Pesca',
    requiresSkill: 300,
  },
  {
    id: 'prof_herbalism',
    name: 'Herbario de Loto Negro',
    short: 'Herboristería 300',
    description: 'Pétalos prensados de Loto Negro sobre ciruela nocturno y hojas salvia.',
    swatch: 'radial-gradient(circle at 28% 28%, #c084fc 0%, #4a2159 50%, #150e20 100%)',
    ring: '#c084fc',
    cssClass: 'book-skin-prof_herbalism',
    requiresProfession: 'herbalism',
    requiresProfessionName: 'Herboristería',
    requiresSkill: 300,
  },
  {
    id: 'prof_mining',
    name: 'Veta de Mitril',
    short: 'Minería 300',
    description: 'Roca de caverna con vetas diagonales brillantes de mitril y plata.',
    swatch: 'radial-gradient(circle at 28% 28%, #cbd5e1, #334155 56%, #11161d 100%)',
    ring: '#93c5fd',
    cssClass: 'book-skin-prof_mining',
    requiresProfession: 'mining',
    requiresProfessionName: 'Minería',
    requiresSkill: 300,
  },
  {
    id: 'prof_skinning',
    name: 'Pergamino de Escamas',
    short: 'Desuello 300',
    description: 'Trama de escamas de dragón carmesí y filo curtido de cazador.',
    swatch: 'radial-gradient(circle at 28% 28%, #f87171, #63231d 56%, #1d1211 100%)',
    ring: '#fdba74',
    cssClass: 'book-skin-prof_skinning',
    requiresProfession: 'skinning',
    requiresProfessionName: 'Desuello',
    requiresSkill: 300,
  },
]

export const BOOK_SKINS = [...BASE_BOOK_SKINS, ...PROFESSION_BOOK_SKINS]

export function getBookSkin(id) {
  return BOOK_SKINS.find((s) => s.id === id) || BOOK_SKINS[0]
}

export function isBookSkinUnlocked(skinOrId, maxedProfessions = []) {
  const skin = typeof skinOrId === 'string' ? getBookSkin(skinOrId) : skinOrId
  if (!skin || !skin.requiresProfession) return true
  const set = maxedProfessions instanceof Set ? maxedProfessions : new Set(maxedProfessions || [])
  return set.has(skin.requiresProfession)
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
