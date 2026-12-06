<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Calendar,
  MapPin,
  Package,
  Plus,
  Check,
  Clock,
  Trash2,
  X,
  Mail,
  Shield,
  Search,
  Sparkles,
  ExternalLink,
  Users,
  Radio,
  UserPlus,
  UserMinus,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import {
  BOARD_DURATION_OPTIONS,
  BOARD_ITEMS,
  EVENT_GROUP_CAPS,
  buildEventGroups,
  buildLocalEventTimestamps,
  computeGuildCodPricing,
  formatLocalEventDateTime,
  formatTimeRemaining,
} from '@/lib/boardItems'
import { characterSheetPath, wowClassColorClass, wowheadItemUrl } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'
import WowMoney from '@/components/WowMoney.vue'
import WowRoleBadge from '@/components/WowRoleBadge.vue'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const posts = ref([])
const ahPrices = ref({})
const myRosterChars = ref([])
const allRosterByKey = ref({})
const matchingCrafters = ref([])
const taggedCrafters = ref([])
const searchingCrafters = ref(false)
let crafterSearchTimer = null
const loading = ref(true)
const error = ref('')
const statusMessage = ref('')
const activeFilter = ref('all') // 'all' | 'event' | 'request'
const nowMs = ref(Date.now())

// Modal: Nueva Petición de Recursos (lista multi-ítem · 24 / 48 / 72 hs)
const showRequestModal = ref(false)
const itemSearch = ref('')
const selectedCatalogItem = ref(BOARD_ITEMS[0])
const customItemMode = ref(false)
const manualPriceOverride = ref(false)
const requestItems = ref([])
const requestForm = ref({
  item_id: BOARD_ITEMS[0].id,
  item_name: BOARD_ITEMS[0].name,
  item_category: BOARD_ITEMS[0].category,
  quantity_total: 20,
  duration_hours: 24,
  recipient_character: '',
  description: '',
  gold: 0,
  silver: 1,
  copper: 80,
})
const submittingRequest = ref(false)

// Modal: Nuevo Evento Oficial (sin límite artificial de 24h; cierra a las 00:00 del día siguiente)
const showEventModal = ref(false)
const eventForm = ref({
  title: '',
  event_date: '',
  event_time: '22:00',
  event_location: '',
  description: '',
})
const submittingEvent = ref(false)

// Modal: Participar en Evento (rol automático + ¿stream? + selección de grupo 1T/3D/1H)
const signupTarget = ref(null)
const signupForm = ref({
  character_name: '',
  role: 'dps',
  is_streaming: false,
  group_number: 1,
})
const submittingSignup = ref(false)

// Modal: Tomar / Entregar Petición (total o parcial, 1 o varios recursos)
const fulfillTarget = ref(null)
const fulfillForm = ref({
  quantity: 1,
  deliveries: [],
  contributor_name: '',
  note: '',
})
const submittingFulfill = ref(false)
const lastCodReceipt = ref(null)

let clockTimer = null

const eventCount = computed(() => posts.value.filter((p) => p.type === 'event').length)
const requestCount = computed(() => posts.value.filter((p) => p.type === 'request').length)

const visiblePosts = computed(() => {
  if (activeFilter.value === 'all') return posts.value
  return posts.value.filter((p) => p.type === activeFilter.value)
})

const filteredCatalogItems = computed(() => {
  const q = itemSearch.value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (!q) return BOARD_ITEMS.slice(0, 12)
  return BOARD_ITEMS.filter((item) => {
    const hay = `${item.name} ${item.category}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    return hay.includes(q)
  }).slice(0, 14)
})

const selectedSignupChar = computed(() => {
  const nameLower = String(signupForm.value.character_name || '').trim().toLowerCase()
  const normKey = nameLower
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
  return (
    myRosterChars.value.find(
      (c) =>
        String(c.name || '').trim().toLowerCase() === nameLower ||
        String(c.name_key || '').trim().toLowerCase() === normKey,
    ) ||
    allRosterByKey.value[normKey] ||
    null
  )
})

const effectiveSignupRole = computed(() => {
  const chosen = signupForm.value.role
  if (chosen === 'tank' || chosen === 'healer' || chosen === 'dps') return chosen
  const auto = selectedSignupChar.value?.role
  if (auto === 'tank' || auto === 'healer' || auto === 'dps') return auto
  return 'dps'
})

const signupGroupState = computed(() => {
  if (!signupTarget.value) return { groups: [], selectableGroups: [] }
  return buildEventGroups(
    signupTarget.value.signups || [],
    effectiveSignupRole.value,
    auth.user?.id || '',
  )
})

const localTimeZone = computed(() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'hora local'
  } catch {
    return 'hora local'
  }
})

function eventDisplayTime(post) {
  return formatLocalEventDateTime(post?.event_date_iso, post?.event_date_label || '')
}

function todayLocalDateStr() {
  const d = new Date()
  const y = d.getFullYear()
  const m = String(d.getMonth() + 1).padStart(2, '0')
  const day = String(d.getDate()).padStart(2, '0')
  return `${y}-${m}-${day}`
}

function nextDayCloseLabel(dateStr) {
  const m = String(dateStr || '').match(/^(\d{4})-(\d{2})-(\d{2})$/)
  if (!m) return ''
  const next = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]) + 1)
  const dd = String(next.getDate()).padStart(2, '0')
  const mm = String(next.getMonth() + 1).padStart(2, '0')
  return `${dd}/${mm} a las 00:00 hs`
}

function roleLabel(role) {
  if (role === 'tank') return 'Tank'
  if (role === 'healer') return 'Healer'
  return 'DPS'
}

function liveUnitAhPrice(item) {
  if (!item) return 0
  const fromServer = Number(ahPrices.value?.[item.id] || 0)
  return fromServer > 0 ? fromServer : Number(item.defaultPrice || 0)
}

function splitCopperToGsc(totalCopper) {
  const safe = Math.max(0, Math.round(Number(totalCopper) || 0))
  return {
    gold: Math.floor(safe / 10000),
    silver: Math.floor((safe % 10000) / 100),
    copper: safe % 100,
  }
}

const requestUnitAhCopper = computed(() => {
  if (customItemMode.value || manualPriceOverride.value) {
    const g = Math.max(0, Math.floor(Number(requestForm.value.gold) || 0))
    const s = Math.max(0, Math.floor(Number(requestForm.value.silver) || 0))
    const c = Math.max(0, Math.floor(Number(requestForm.value.copper) || 0))
    return g * 10000 + s * 100 + c
  }
  return liveUnitAhPrice(selectedCatalogItem.value)
})

const requestPricing = computed(() =>
  computeGuildCodPricing(requestUnitAhCopper.value, requestForm.value.quantity_total),
)

const cartSummary = computed(() => {
  const source =
    requestItems.value.length > 0
      ? requestItems.value
      : requestForm.value.item_name.trim().length >= 2
        ? [
            {
              item_id: customItemMode.value
                ? Number(requestForm.value.item_id || 0)
                : Number(selectedCatalogItem.value?.id || 0),
              item_name: requestForm.value.item_name.trim(),
              item_category: requestForm.value.item_category || 'Recurso',
              quantity_total: Math.max(1, Math.floor(Number(requestForm.value.quantity_total) || 1)),
              unit_ah_copper: requestUnitAhCopper.value,
              unit_cod_copper:
                requestUnitAhCopper.value > 0
                  ? Math.max(1, Math.round(requestUnitAhCopper.value * 0.5))
                  : 0,
            },
          ]
        : []

  let totalUnits = 0
  let totalAhCopper = 0
  let totalCodCopper = 0
  for (const it of source) {
    const qty = Math.max(1, Math.floor(Number(it.quantity_total) || 1))
    const uAh = Math.max(0, Math.round(Number(it.unit_ah_copper) || 0))
    const uCod =
      it.unit_cod_copper !== undefined
        ? Math.max(0, Math.round(Number(it.unit_cod_copper) || 0))
        : uAh > 0
          ? Math.max(1, Math.round(uAh * 0.5))
          : 0
    totalUnits += qty
    totalAhCopper += uAh * qty
    totalCodCopper += uCod * qty
  }
  return {
    count: source.length,
    totalUnits,
    totalAhCopper,
    totalCodCopper,
    savedCopper: Math.max(0, totalAhCopper - totalCodCopper),
  }
})

const fulfillIsMultiItem = computed(() => (fulfillTarget.value?.items?.length || 0) > 1)

const fulfillRemaining = computed(() => {
  if (!fulfillTarget.value) return 0
  return Math.max(
    0,
    Number(fulfillTarget.value.quantity_total || 0) -
      Number(fulfillTarget.value.quantity_delivered || 0),
  )
})

const fulfillSelectedUnits = computed(() => {
  if (!fulfillTarget.value) return 0
  if (fulfillIsMultiItem.value) {
    return (fulfillForm.value.deliveries || []).reduce(
      (acc, d) => acc + Math.max(0, Math.min(d.remaining, Math.floor(Number(d.quantity) || 0))),
      0,
    )
  }
  return Math.max(
    1,
    Math.min(fulfillRemaining.value || 1, Math.floor(Number(fulfillForm.value.quantity) || 1)),
  )
})

const fulfillCodTotal = computed(() => {
  if (!fulfillTarget.value) return 0
  if (fulfillIsMultiItem.value) {
    return (fulfillForm.value.deliveries || []).reduce((acc, d) => {
      const q = Math.max(0, Math.min(d.remaining, Math.floor(Number(d.quantity) || 0)))
      return acc + Math.max(0, Number(d.unit_cod_copper || 0)) * q
    }, 0)
  }
  const qty = fulfillSelectedUnits.value
  const unitCod =
    fulfillTarget.value.items?.[0]?.unit_cod_copper ?? fulfillTarget.value.unit_cod_copper ?? 0
  return Math.max(0, Number(unitCod || 0)) * qty
})

const fulfillAhTotal = computed(() => {
  if (!fulfillTarget.value) return 0
  if (fulfillIsMultiItem.value) {
    return (fulfillForm.value.deliveries || []).reduce((acc, d) => {
      const q = Math.max(0, Math.min(d.remaining, Math.floor(Number(d.quantity) || 0)))
      return acc + Math.max(0, Number(d.unit_ah_copper || 0)) * q
    }, 0)
  }
  const qty = fulfillSelectedUnits.value
  const unitAh =
    fulfillTarget.value.items?.[0]?.unit_ah_copper ?? fulfillTarget.value.unit_ah_copper ?? 0
  return Math.max(0, Number(unitAh || 0)) * qty
})

function flashStatus(msg) {
  statusMessage.value = msg
  setTimeout(() => {
    if (statusMessage.value === msg) statusMessage.value = ''
  }, 6000)
}

function postRemaining(post) {
  return Math.max(0, Number(post.quantity_total || 0) - Number(post.quantity_delivered || 0))
}

function postProgressPercent(post) {
  const total = Math.max(1, Number(post.quantity_total || 1))
  return Math.min(100, Math.round((Number(post.quantity_delivered || 0) / total) * 100))
}

function mySignupFor(post) {
  if (!auth.user?.id || !Array.isArray(post.signups)) return null
  return post.signups.find((s) => s.user_id === auth.user.id) || null
}

function groupsForEvent(post) {
  return buildEventGroups(post.signups || []).groups
}

function canDeletePost(post) {
  if (!auth.isMember || !auth.user) return false
  return auth.isAdmin || post.author_user_id === auth.user.id
}

async function loadMyRosterChars() {
  if (!auth.isMember || !auth.user?.id) return
  try {
    const data = await apiFetch('/api/members')
    const byKey = {}
    const norm = (s) =>
      String(s || '')
        .trim()
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/\s+/g, ' ')

    for (const m of data.members || []) {
      for (const c of m.characters || []) {
        const key = c.name_key || norm(c.name)
        if (!key) continue
        byKey[key] = {
          name: c.name,
          name_key: key,
          class_name: c.class_name || '',
          role: c.role || '',
          spec_name: c.spec_name || '',
          level: Number(c.level || 0),
          avatar_url: c.avatar_url || '',
        }
      }
    }
    for (const u of data.unlinkedTracked || []) {
      const key = u.name_key || norm(u.display_name)
      if (!key || byKey[key]) continue
      byKey[key] = {
        name: u.display_name,
        name_key: key,
        class_name: u.class_name || '',
        role: u.role || '',
        spec_name: u.spec_name || '',
        level: Number(u.level || 0),
        avatar_url: u.avatar_url || '',
      }
    }
    allRosterByKey.value = byKey

    const me = (data.members || []).find((m) => m.id === auth.user.id)
    myRosterChars.value = (me?.characters || []).map((c) => ({
      name: c.name,
      name_key: c.name_key || norm(c.name),
      class_name: c.class_name || '',
      role: c.role || '',
      spec_name: c.spec_name || '',
      level: Number(c.level || 0),
      avatar_url: c.avatar_url || '',
    }))
  } catch {
    // Opcional: si falla, igual se usa el nombre principal de la cuenta
  }
}

async function loadBoard(force = false) {
  loading.value = true
  try {
    const [boardData, priceData] = await Promise.all([
      apiFetch('/api/board', { force }),
      apiFetch('/api/professions/prices').catch(() => ({ prices: {} })),
    ])
    posts.value = boardData.posts || []
    ahPrices.value = priceData?.prices || {}
    nowMs.value = Date.now()
    if (auth.isMember && myRosterChars.value.length === 0) {
      loadMyRosterChars()
    }
  } catch (err) {
    error.value = err.message || 'No se pudo cargar el tablón de anuncios.'
  } finally {
    loading.value = false
  }
}

function normalizeNameKey(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
}

function isCrafterTagged(nameKey) {
  const key = normalizeNameKey(nameKey)
  return taggedCrafters.value.some((c) => normalizeNameKey(c.name_key || c.name) === key)
}

function toggleTaggedCrafter(crafter) {
  const name = String(crafter?.name || '').trim()
  if (!name) return
  const key = normalizeNameKey(crafter?.name_key || name)
  if (isCrafterTagged(key)) {
    taggedCrafters.value = taggedCrafters.value.filter(
      (c) => normalizeNameKey(c.name_key || c.name) !== key,
    )
  } else if (taggedCrafters.value.length < 8) {
    taggedCrafters.value = [...taggedCrafters.value, { name, name_key: key }]
  }
}

const displayCrafterOptions = computed(() => {
  const byKey = new Map()
  for (const c of matchingCrafters.value) {
    const key = normalizeNameKey(c.name_key || c.name)
    if (!key) continue
    if (!byKey.has(key)) byKey.set(key, c)
  }
  for (const t of taggedCrafters.value) {
    const key = normalizeNameKey(t.name_key || t.name)
    if (!key || byKey.has(key)) continue
    const rosterMatch = allRosterByKey.value[key]
    byKey.set(key, {
      name: t.name,
      name_key: key,
      class_name: rosterMatch?.class_name || '',
      profession_name: '',
      recipe_name: '',
    })
  }
  return Array.from(byKey.values())
})

async function searchCraftersForItem(query, itemId) {
  const q = String(query || '').trim()
  const idNum = Math.max(0, Math.floor(Number(itemId) || 0))
  if (q.length < 2 && idNum === 0) {
    matchingCrafters.value = []
    return
  }
  searchingCrafters.value = true
  try {
    const params = new URLSearchParams()
    if (q.length >= 2) params.set('q', q)
    if (idNum > 0) params.set('item_id', String(idNum))
    const data = await apiFetch(`/api/crafters?${params.toString()}`)
    matchingCrafters.value = data.crafters || []
  } catch {
    matchingCrafters.value = []
  } finally {
    searchingCrafters.value = false
  }
}

function scheduleCrafterSearch() {
  if (crafterSearchTimer) clearTimeout(crafterSearchTimer)
  if (!showRequestModal.value) return
  const q = requestForm.value.item_name
  const idNum = customItemMode.value
    ? Number(requestForm.value.item_id || 0)
    : Number(selectedCatalogItem.value?.id || 0)
  crafterSearchTimer = setTimeout(() => {
    searchCraftersForItem(q, idNum)
  }, 260)
}

function selectCatalogItem(item) {
  selectedCatalogItem.value = item
  customItemMode.value = false
  manualPriceOverride.value = false
  requestForm.value.item_id = Number(item.id || 0)
  requestForm.value.item_name = item.name
  requestForm.value.item_category = item.category
  const gsc = splitCopperToGsc(liveUnitAhPrice(item))
  requestForm.value.gold = gsc.gold
  requestForm.value.silver = gsc.silver
  requestForm.value.copper = gsc.copper
}

function enableCustomItem() {
  customItemMode.value = true
  manualPriceOverride.value = true
  selectedCatalogItem.value = null
  requestForm.value.item_id = 0
  requestForm.value.item_name = itemSearch.value.trim()
  requestForm.value.item_category = 'Encargo'
  requestForm.value.gold = 0
  requestForm.value.silver = 10
  requestForm.value.copper = 0
}

function addCurrentItemToList() {
  const name = String(requestForm.value.item_name || '').trim().slice(0, 80)
  const qty = Math.max(1, Math.min(9999, Math.floor(Number(requestForm.value.quantity_total) || 1)))
  if (name.length < 2) {
    error.value = 'Indicá un recurso válido antes de agregarlo a la lista.'
    return
  }
  if (requestItems.value.length >= 15) {
    error.value = 'Podés agregar hasta 15 recursos por pedido.'
    return
  }
  error.value = ''
  const itemId = customItemMode.value
    ? Number(requestForm.value.item_id || 0)
    : Number(selectedCatalogItem.value?.id || 0)
  const unitAh = requestUnitAhCopper.value
  const unitCod = unitAh > 0 ? Math.max(1, Math.round(unitAh * 0.5)) : 0
  const customPrice = customItemMode.value || manualPriceOverride.value

  // Si ya existe el mismo ítem en la lista, sumar la cantidad
  const existingIdx = requestItems.value.findIndex((it) =>
    itemId > 0 ? it.item_id === itemId : it.item_name.toLowerCase() === name.toLowerCase(),
  )
  if (existingIdx >= 0) {
    const next = [...requestItems.value]
    next[existingIdx] = {
      ...next[existingIdx],
      quantity_total: Math.min(9999, next[existingIdx].quantity_total + qty),
      unit_ah_copper: unitAh,
      unit_cod_copper: unitCod,
      custom_price: customPrice,
    }
    requestItems.value = next
  } else {
    requestItems.value = [
      ...requestItems.value,
      {
        item_id: itemId,
        item_name: name,
        item_category: requestForm.value.item_category || 'Recurso',
        quantity_total: qty,
        unit_ah_copper: unitAh,
        unit_cod_copper: unitCod,
        custom_price: customPrice,
      },
    ]
  }
  itemSearch.value = ''
}

function removeRequestItem(idx) {
  requestItems.value = requestItems.value.filter((_, i) => i !== idx)
}

function openRequestModal() {
  error.value = ''
  itemSearch.value = ''
  requestItems.value = []
  taggedCrafters.value = []
  matchingCrafters.value = []
  selectCatalogItem(BOARD_ITEMS[0])
  requestForm.value.quantity_total = 20
  requestForm.value.duration_hours = 24
  requestForm.value.recipient_character = auth.displayName || ''
  requestForm.value.description = ''
  showRequestModal.value = true
  scheduleCrafterSearch()
}

function openEventModal() {
  error.value = ''
  eventForm.value = {
    title: '',
    event_date: todayLocalDateStr(),
    event_time: '22:00',
    event_location: '',
    description: '',
  }
  showEventModal.value = true
}

async function openSignupModal(post) {
  error.value = ''
  if (myRosterChars.value.length === 0 || Object.keys(allRosterByKey.value).length === 0) {
    await loadMyRosterChars()
  }
  signupTarget.value = post
  const existing = mySignupFor(post)
  const defaultChar =
    existing?.character_name || myRosterChars.value[0]?.name || auth.displayName || ''
  const normKey = String(defaultChar || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
  const matchedChar =
    myRosterChars.value.find(
      (c) => c.name.toLowerCase() === defaultChar.toLowerCase() || c.name_key === normKey,
    ) ||
    allRosterByKey.value[normKey] ||
    null
  const detectedRole =
    matchedChar?.role || existing?.role || 'dps'

  const { selectableGroups } = buildEventGroups(
    post.signups || [],
    detectedRole,
    auth.user?.id || '',
  )
  const preferredGroup =
    existing && selectableGroups.some((g) => g.groupNumber === existing.group_number && g.hasSlot)
      ? existing.group_number
      : selectableGroups.find((g) => g.hasSlot)?.groupNumber || 1

  signupForm.value = {
    character_name: defaultChar,
    role: detectedRole,
    is_streaming: Boolean(existing?.is_streaming),
    group_number: preferredGroup,
  }
}

function syncSignupGroupForRole() {
  const { selectableGroups } = buildEventGroups(
    signupTarget.value?.signups || [],
    effectiveSignupRole.value,
    auth.user?.id || '',
  )
  const currentStillValid = selectableGroups.some(
    (g) => g.groupNumber === signupForm.value.group_number && g.hasSlot,
  )
  if (!currentStillValid) {
    signupForm.value.group_number = selectableGroups.find((g) => g.hasSlot)?.groupNumber || 1
  }
}

function handleSignupCharacterChange(nextName) {
  signupForm.value.character_name = nextName
  const normKey = String(nextName || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
  const matched =
    myRosterChars.value.find(
      (c) => c.name.toLowerCase() === String(nextName || '').toLowerCase() || c.name_key === normKey,
    ) ||
    allRosterByKey.value[normKey] ||
    null
  if (matched?.role) {
    signupForm.value.role = matched.role
  }
  syncSignupGroupForRole()
}

function handleSignupRoleChange(nextRole) {
  signupForm.value.role = nextRole
  syncSignupGroupForRole()
}

function openFulfillModal(post) {
  error.value = ''
  fulfillTarget.value = post
  const rem = postRemaining(post)
  const items = Array.isArray(post.items) && post.items.length > 0 ? post.items : []
  fulfillForm.value = {
    quantity: rem,
    deliveries: items.map((it, idx) => {
      const itemRem = Math.max(0, Number(it.quantity_total || 0) - Number(it.quantity_delivered || 0))
      return {
        index: idx,
        item_id: it.item_id || 0,
        item_name: it.item_name,
        remaining: itemRem,
        unit_ah_copper: Number(it.unit_ah_copper || 0),
        unit_cod_copper: Number(it.unit_cod_copper || 0),
        quantity: itemRem,
      }
    }),
    contributor_name: auth.displayName || '',
    note: '',
  }
}

function setAllFulfillDeliveries(mode) {
  fulfillForm.value.deliveries = (fulfillForm.value.deliveries || []).map((d) => ({
    ...d,
    quantity: mode === 'all' ? d.remaining : 0,
  }))
}

async function submitRequest() {
  submittingRequest.value = true
  error.value = ''
  try {
    let itemsPayload = requestItems.value.map((it) => ({
      item_id: it.item_id || 0,
      item_name: it.item_name,
      item_category: it.item_category || 'Recurso',
      quantity_total: Math.max(1, Math.floor(Number(it.quantity_total) || 1)),
      unit_ah_copper: Math.max(0, Math.round(Number(it.unit_ah_copper) || 0)),
      custom_price: Boolean(it.custom_price),
    }))

    // Si el usuario no tocó "+ Agregar a la lista" y tiene un recurso seleccionado, enviarlo directo
    if (itemsPayload.length === 0) {
      const resolvedItemId = customItemMode.value
        ? Number(requestForm.value.item_id || 0)
        : Number(selectedCatalogItem.value?.id || 0)
      itemsPayload = [
        {
          item_id: resolvedItemId,
          item_name: requestForm.value.item_name,
          item_category: requestForm.value.item_category || 'Recurso',
          quantity_total: Math.max(1, Math.floor(Number(requestForm.value.quantity_total) || 1)),
          unit_ah_copper: requestUnitAhCopper.value,
          custom_price: customItemMode.value || manualPriceOverride.value,
        },
      ]
    }

    await apiFetch('/api/board', {
      method: 'POST',
      body: {
        type: 'request',
        items: itemsPayload,
        duration_hours: Number(requestForm.value.duration_hours) || 24,
        recipient_character: requestForm.value.recipient_character || auth.displayName,
        description: requestForm.value.description,
        tagged_crafters: taggedCrafters.value,
      },
    })
    showRequestModal.value = false
    requestItems.value = []
    taggedCrafters.value = []
    flashStatus(
      `Petición de ${itemsPayload.length === 1 ? itemsPayload[0].item_name : `${itemsPayload.length} recursos`} publicada por ${requestForm.value.duration_hours} hs (-50% C.O.D.).`,
    )
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  } finally {
    submittingRequest.value = false
  }
}

async function submitEvent() {
  submittingEvent.value = true
  error.value = ''
  try {
    const ts = buildLocalEventTimestamps(eventForm.value.event_date, eventForm.value.event_time)
    if (!ts) {
      throw new Error('Elegí una fecha y hora válidas.')
    }
    await apiFetch('/api/board', {
      method: 'POST',
      body: {
        type: 'event',
        title: eventForm.value.title,
        event_date: eventForm.value.event_date,
        event_time: eventForm.value.event_time,
        event_at_iso: ts.eventAtIso,
        event_expires_iso: ts.expiresAtIso,
        event_location: eventForm.value.event_location,
        description: eventForm.value.description,
      },
    })
    showEventModal.value = false
    flashStatus(
      `Evento oficial publicado. Cada miembro lo verá en su propia hora local hasta el ${nextDayCloseLabel(eventForm.value.event_date)}.`,
    )
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  } finally {
    submittingEvent.value = false
  }
}

async function submitSignup() {
  if (!signupTarget.value) return
  submittingSignup.value = true
  error.value = ''
  try {
    const res = await apiFetch(`/api/board/${encodeURIComponent(signupTarget.value.id)}/signup`, {
      method: 'POST',
      body: {
        character_name: signupForm.value.character_name || auth.displayName,
        role: effectiveSignupRole.value,
        group_number: Number(signupForm.value.group_number) || 1,
        is_streaming: Boolean(signupForm.value.is_streaming),
      },
    })
    const groupNum = res.groupNumber || signupForm.value.group_number
    const roleText = roleLabel(res.role || effectiveSignupRole.value)
    signupTarget.value = null
    flashStatus(`¡Anotado en el Grupo ${groupNum} como ${roleText}!`)
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  } finally {
    submittingSignup.value = false
  }
}

async function cancelSignup(post) {
  if (!window.confirm(`¿Cancelar tu participación en "${post.title}"?`)) return
  error.value = ''
  try {
    await apiFetch(`/api/board/${encodeURIComponent(post.id)}/signup`, {
      method: 'DELETE',
    })
    flashStatus('Cancelaste tu asistencia al evento.')
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  }
}

async function submitFulfill() {
  if (!fulfillTarget.value) return
  submittingFulfill.value = true
  error.value = ''
  try {
    const target = fulfillTarget.value
    let bodyPayload
    let receiptSummary
    let receiptQty

    if (fulfillIsMultiItem.value) {
      const deliveries = (fulfillForm.value.deliveries || [])
        .map((d) => ({
          index: d.index,
          item_name: d.item_name,
          quantity: Math.max(0, Math.min(d.remaining, Math.floor(Number(d.quantity) || 0))),
        }))
        .filter((d) => d.quantity > 0)
      if (deliveries.length === 0) {
        throw new Error('Indicá al menos 1 recurso para entregar.')
      }
      receiptQty = deliveries.reduce((acc, d) => acc + d.quantity, 0)
      receiptSummary = deliveries.map((d) => `${d.quantity}× ${d.item_name}`).join(', ')
      bodyPayload = {
        deliveries: deliveries.map((d) => ({ index: d.index, quantity: d.quantity })),
        contributor_name: fulfillForm.value.contributor_name || auth.displayName,
        note: fulfillForm.value.note,
      }
    } else {
      const qty = Math.floor(Number(fulfillForm.value.quantity) || 0)
      receiptQty = qty
      receiptSummary = `${qty} × ${target.item_name}`
      bodyPayload = {
        quantity: qty,
        contributor_name: fulfillForm.value.contributor_name || auth.displayName,
        note: fulfillForm.value.note,
      }
    }

    const res = await apiFetch(`/api/board/${encodeURIComponent(target.id)}/fulfill`, {
      method: 'POST',
      body: bodyPayload,
    })
    lastCodReceipt.value = {
      recipient: target.recipient_character || target.author_name,
      summary: receiptSummary,
      quantity: receiptQty,
      codTotalCopper: res.codTotalCopper,
      completed: res.post?.status === 'completed',
    }
    fulfillTarget.value = null
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  } finally {
    submittingFulfill.value = false
  }
}

async function deletePost(post) {
  if (!window.confirm(`¿Retirar "${post.title}" del Tablón de Anuncios?`)) return
  error.value = ''
  try {
    await apiFetch(`/api/board/${encodeURIComponent(post.id)}`, { method: 'DELETE' })
    flashStatus('Anuncio retirado del tablón.')
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  }
}

function applyBoardQueryPrefill() {
  const pedir = String(route.query?.pedir || '').trim()
  if (!pedir) return

  const tablonEl = document.getElementById('tablon')
  if (tablonEl) {
    tablonEl.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  if (!auth.isMember) {
    statusMessage.value = `Iniciá sesión como miembro para publicar tu pedido de «${pedir}» en el Tablón.`
    return
  }

  const itemIdParam = Math.max(0, Math.floor(Number(route.query?.itemId) || 0))
  const catParam = String(route.query?.cat || '').trim()
  const crafterParam = String(route.query?.crafter || '').trim()

  error.value = ''
  itemSearch.value = ''
  const catalogMatch =
    itemIdParam > 0 ? BOARD_ITEMS.find((i) => Number(i.id) === itemIdParam) : null

  if (catalogMatch) {
    selectCatalogItem(catalogMatch)
  } else {
    customItemMode.value = true
    manualPriceOverride.value = true
    selectedCatalogItem.value = null
    requestForm.value.item_id = itemIdParam
    requestForm.value.item_name = pedir.slice(0, 80)
    requestForm.value.item_category = (catParam || 'Encargo').slice(0, 40)
    requestForm.value.gold = 0
    requestForm.value.silver = 10
    requestForm.value.copper = 0
  }

  requestForm.value.quantity_total = 1
  requestForm.value.duration_hours = 48
  requestForm.value.recipient_character = auth.displayName || ''
  requestForm.value.description = ''

  // Agregar inmediatamente a la lista visible de recursos del pedido
  requestItems.value = []
  addCurrentItemToList()

  taggedCrafters.value = crafterParam
    ? [{ name: crafterParam.slice(0, 40), name_key: normalizeNameKey(crafterParam) }]
    : []

  showRequestModal.value = true
  searchCraftersForItem(requestForm.value.item_name, requestForm.value.item_id)

  const cleanedQuery = { ...route.query }
  delete cleanedQuery.pedir
  delete cleanedQuery.itemId
  delete cleanedQuery.cat
  delete cleanedQuery.crafter
  router.replace({ query: cleanedQuery, hash: '#tablon' }).catch(() => {})
}

watch(
  () => [showRequestModal.value, requestForm.value.item_name, requestForm.value.item_id],
  ([open]) => {
    if (open) scheduleCrafterSearch()
  },
)

watch(
  () => [auth.isMember, route.query?.pedir],
  ([isMember, pedir]) => {
    if (isMember && pedir) {
      applyBoardQueryPrefill()
    }
  },
)

onMounted(() => {
  loadBoard()
  if (route.query?.pedir) {
    applyBoardQueryPrefill()
  }
  clockTimer = setInterval(() => {
    nowMs.value = Date.now()
  }, 60_000)
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
  if (crafterSearchTimer) clearTimeout(crafterSearchTimer)
})
</script>

<template>
  <section
    id="tablon"
    aria-label="Tablón de Anuncios de la Hermandad"
    class="mx-auto max-w-7xl px-4 pt-12 pb-4 sm:px-6 lg:px-8"
  >
    <div class="grimorio-panel relative overflow-hidden rounded-2xl p-6 sm:p-8">
      <!-- Encabezado del Tablón -->
      <div class="flex flex-col justify-between gap-4 border-b border-[var(--border-gold)] pb-5 lg:flex-row lg:items-end">
        <div>
          <p class="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.22em] text-[#ebd074] uppercase">
            <span class="h-1.5 w-1.5 rounded-full bg-[#e80088]" aria-hidden="true" />
            Tablón Oficial · Eventos con Grupos · Pedidos 24/48/72 hs
          </p>
          <h2 class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] sm:text-3xl">
            Tablón de Anuncios de la Hermandad
          </h2>
          <p class="mt-1 max-w-2xl text-sm text-[#9da7c0]">
            Eventos convocados por el Líder con armado automático de grupos (<strong class="text-[#f3ede0]">1 Tank · 3 DPS · 1 Healer</strong>) y peticiones de recursos con
            <strong class="text-[#ebd074]">Contra Reembolso (-50% Hermandad)</strong>.
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <button
            v-if="auth.isAdmin"
            type="button"
            class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
            @click="openEventModal"
          >
            <Calendar class="h-3.5 w-3.5" aria-hidden="true" />
            Nuevo Evento
          </button>

          <button
            v-if="auth.isMember"
            type="button"
            class="btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs"
            @click="openRequestModal"
          >
            <Plus class="h-4 w-4" aria-hidden="true" />
            Pedir Recurso
          </button>

          <RouterLink
            v-else
            to="/acceso"
            class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
          >
            <Mail class="h-3.5 w-3.5" aria-hidden="true" />
            Ingresar para participar o pedir
          </RouterLink>
        </div>
      </div>

      <!-- Barra de filtros rápidos -->
      <div class="mt-4 flex flex-wrap items-center justify-between gap-3">
        <div class="flex flex-wrap items-center gap-1.5" role="group" aria-label="Filtrar tablón">
          <button
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              activeFilter === 'all'
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0d1324] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="activeFilter = 'all'"
          >
            Todos ({{ posts.length }})
          </button>
          <button
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              activeFilter === 'event'
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0d1324] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="activeFilter = 'event'"
          >
            Eventos ({{ eventCount }})
          </button>
          <button
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              activeFilter === 'request'
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0d1324] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="activeFilter = 'request'"
          >
            Peticiones de Recursos ({{ requestCount }})
          </button>
        </div>

        <span class="inline-flex items-center gap-1.5 text-[11px] text-[#8d98b5]">
          <Clock class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
          Eventos cierran al día siguiente (00:00 hs) · Pedidos duran 24/48/72 hs
        </span>
      </div>

      <!-- Comprobante de envío Contra Reembolso tras tomar un encargo -->
      <div
        v-if="lastCodReceipt"
        role="status"
        class="mt-4 flex flex-col justify-between gap-3 rounded-xl border border-emerald-400/45 bg-emerald-500/12 p-4 sm:flex-row sm:items-center"
      >
        <div class="flex items-start gap-3">
          <Mail class="mt-0.5 h-5 w-5 shrink-0 text-emerald-300" aria-hidden="true" />
          <div class="text-xs leading-relaxed text-emerald-100">
            <p class="font-display text-sm font-bold text-emerald-200">
              {{
                lastCodReceipt.completed
                  ? '¡Encargo completado y sellado como ENTREGADO!'
                  : '¡Entrega parcial registrada en el tablón!'
              }}
            </p>
            <p class="mt-0.5">
              Enviá por correo en WoW a
              <strong class="text-white">{{ lastCodReceipt.recipient }}</strong>:
              <strong class="text-[#ebd074]">{{ lastCodReceipt.summary }}</strong>
              <template v-if="lastCodReceipt.codTotalCopper > 0">
                a <strong>Contra Reembolso (C.O.D.)</strong> por
                <WowMoney :copper="lastCodReceipt.codTotalCopper" class="ml-1 font-bold text-[#ebd074]" />
                <span class="text-emerald-300/90">(50% OFF Hermandad)</span>.
              </template>
            </p>
          </div>
        </div>
        <button
          type="button"
          class="shrink-0 self-end rounded-lg border border-emerald-400/35 px-3 py-1 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/15 sm:self-center"
          @click="lastCodReceipt = null"
        >
          Entendido
        </button>
      </div>

      <div
        v-if="statusMessage"
        role="status"
        class="mt-4 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2.5 text-xs text-emerald-200"
      >
        <Check class="h-4 w-4 shrink-0" aria-hidden="true" />
        {{ statusMessage }}
      </div>

      <p
        v-if="error"
        role="alert"
        class="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200"
      >
        {{ error }}
      </p>

      <!-- Estado de carga -->
      <div
        v-if="loading"
        class="mt-6 grid min-h-[190px] grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3"
      >
        <div
          v-for="n in 3"
          :key="n"
          class="h-48 animate-pulse rounded-2xl border border-white/8 bg-[#0d1324]/70"
        />
      </div>

      <!-- Tablón vacío -->
      <div
        v-else-if="visiblePosts.length === 0"
        class="mt-6 rounded-2xl border border-dashed border-[#d4af37]/30 bg-[#0b1020]/65 px-6 py-10 text-center"
      >
        <Sparkles class="mx-auto h-8 w-8 text-[#ebd074]/70" aria-hidden="true" />
        <p class="mt-2 font-display text-base font-bold text-[#f3ede0]">
          El tablón está despejado por ahora
        </p>
        <p class="mx-auto mt-1 max-w-md text-xs leading-relaxed text-[#9da7c0]">
          Publicá una petición de recursos con 50% de descuento de hermandad o convocá una expedición para armar grupos automáticamente.
        </p>
        <div v-if="auth.isMember" class="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            class="btn-gold inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs"
            @click="openRequestModal"
          >
            <Plus class="h-3.5 w-3.5" aria-hidden="true" />
            Publicar petición
          </button>
          <button
            v-if="auth.isAdmin"
            type="button"
            class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
            @click="openEventModal"
          >
            <Calendar class="h-3.5 w-3.5" aria-hidden="true" />
            Convocar evento
          </button>
        </div>
      </div>

      <!-- Grilla de Anuncios Clavados -->
      <div v-else class="mt-6 grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <article
          v-for="post in visiblePosts"
          :key="post.id"
          class="relative flex flex-col justify-between overflow-hidden rounded-2xl border p-5 transition"
          :class="
            post.type === 'event'
              ? 'border-[#e80088]/45 bg-[linear-gradient(155deg,rgba(24,20,56,0.92)_0%,rgba(12,18,38,0.96)_65%,rgba(38,14,42,0.9)_100%)] shadow-[0_14px_34px_-22px_rgba(232,0,136,0.65)]'
              : post.status === 'completed'
                ? 'border-emerald-400/35 bg-[#0c1522]/85'
                : 'border-[#d4af37]/35 bg-[linear-gradient(180deg,rgba(18,26,46,0.95)_0%,rgba(12,17,32,0.98)_100%)] hover:border-[#ebd074]/60'
          "
        >
          <!-- Chincheta dorada superior -->
          <span
            class="pointer-events-none absolute top-2.5 left-1/2 h-2 w-2 -translate-x-1/2 rounded-full bg-gradient-to-br from-[#fff2b2] to-[#b0831d] shadow-[0_1px_4px_rgba(0,0,0,0.9)]"
            aria-hidden="true"
          />

          <!-- SELLO "ENTREGADO" cuando se completó el 100% -->
          <div
            v-if="post.type === 'request' && post.status === 'completed'"
            class="pointer-events-none absolute top-1/2 left-1/2 z-20 -translate-x-1/2 -translate-y-1/2 -rotate-12 select-none"
          >
            <div class="board-stamp-delivered rounded-lg px-5 py-2 text-center">
              <span class="block font-display text-lg font-extrabold tracking-[0.22em] uppercase sm:text-xl">
                ★ ENTREGADO ★
              </span>
              <span class="block text-[10px] font-semibold tracking-widest uppercase opacity-90">
                Encargo completado
              </span>
            </div>
          </div>

          <div :class="post.status === 'completed' ? 'opacity-65' : ''">
            <!-- Cabecera del anuncio -->
            <div class="flex items-start justify-between gap-2 pt-1">
              <span
                v-if="post.type === 'event'"
                class="badge-spark inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-bold tracking-wider uppercase"
              >
                <Shield class="h-3 w-3" aria-hidden="true" />
                Evento Oficial
              </span>
              <span
                v-else
                class="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/12 px-2.5 py-0.5 text-[10px] font-bold tracking-wider text-[#ebd074] uppercase"
              >
                <Package class="h-3 w-3" aria-hidden="true" />
                {{ post.item_category || 'Recurso' }} · -50% C.O.D.
              </span>

              <div class="flex items-center gap-1.5">
                <span
                  class="inline-flex items-center gap-1 rounded-full border border-white/10 bg-black/25 px-2 py-0.5 font-mono text-[10px] text-[#b7c0d8] tabular-nums"
                  :title="
                    post.type === 'event'
                      ? 'Tiempo restante hasta el cierre automático (00:00 hs del día siguiente)'
                      : 'Tiempo restante en el tablón'
                  "
                >
                  <Clock class="h-2.5 w-2.5 text-[#ebd074]" aria-hidden="true" />
                  {{ formatTimeRemaining(post.expires_at, nowMs) }}
                </span>

                <button
                  v-if="canDeletePost(post)"
                  type="button"
                  class="rounded-md border border-rose-500/35 p-1 text-rose-300 transition hover:bg-rose-500/15"
                  :aria-label="`Retirar anuncio ${post.title}`"
                  title="Retirar del tablón"
                  @click="deletePost(post)"
                >
                  <Trash2 class="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
            </div>

            <!-- CONTENIDO EVENTO OFICIAL CON GRUPOS 1T / 3D / 1H -->
            <template v-if="post.type === 'event'">
              <h3 class="mt-3 font-display text-lg font-bold leading-snug text-[#f7e29c]">
                {{ post.title }}
              </h3>

              <div class="mt-2.5 flex flex-wrap gap-2 text-xs">
                <span
                  v-if="eventDisplayTime(post)"
                  class="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-black/30 px-2.5 py-1 font-semibold text-[#ebd074]"
                  :title="`Convertido automáticamente a tu zona horaria (${localTimeZone})`"
                >
                  <Calendar class="h-3.5 w-3.5" aria-hidden="true" />
                  {{ eventDisplayTime(post) }}
                  <span class="text-[10px] font-normal text-[#b7c0d8]">(tu hora)</span>
                </span>
                <span
                  v-if="post.event_location"
                  class="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-black/25 px-2.5 py-1 text-[#d2d9ec]"
                >
                  <MapPin class="h-3.5 w-3.5 text-[#ff69bd]" aria-hidden="true" />
                  {{ post.event_location }}
                </span>
              </div>

              <p
                v-if="post.description"
                class="mt-3 whitespace-pre-line font-book text-[15px] leading-relaxed text-[#e6e0d2]"
              >
                {{ post.description }}
              </p>

              <!-- Grupos del Evento (1 Tank · 1 Healer · 3 DPS) -->
              <div class="mt-3.5 space-y-2.5">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="inline-flex items-center gap-1 font-semibold text-[#ebd074]">
                    <Users class="h-3.5 w-3.5" aria-hidden="true" />
                    Participantes ({{ post.signups?.length || 0 }})
                  </span>
                  <span class="inline-flex items-center gap-1.5 text-[10px] text-[#9da7c0]">
                    <span>Cupo:</span>
                    <span class="inline-flex items-center gap-0.5 font-mono text-[#bfdbfe] tabular-nums" title="1 Tank por grupo">
                      <WowRoleBadge role="tank" size="xs" />
                      {{ EVENT_GROUP_CAPS.tank }}
                    </span>
                    <span class="inline-flex items-center gap-0.5 font-mono text-[#bbf7d0] tabular-nums" title="1 Healer por grupo">
                      <WowRoleBadge role="healer" size="xs" />
                      {{ EVENT_GROUP_CAPS.healer }}
                    </span>
                    <span class="inline-flex items-center gap-0.5 font-mono text-[#fecaca] tabular-nums" title="3 DPS por grupo">
                      <WowRoleBadge role="dps" size="xs" />
                      {{ EVENT_GROUP_CAPS.dps }}
                    </span>
                  </span>
                </div>

                <div
                  v-for="grp in groupsForEvent(post)"
                  :key="grp.groupNumber"
                  class="rounded-xl border border-white/10 bg-black/25 p-2.5"
                >
                  <div class="flex items-center justify-between border-b border-white/8 pb-1.5 text-[11px]">
                    <span class="font-display font-bold text-[#f3ede0]">
                      Grupo {{ grp.groupNumber }}
                    </span>
                    <span class="inline-flex items-center gap-2 font-mono text-[10px] text-[#b7c0d8] tabular-nums">
                      <span class="inline-flex items-center gap-1" title="Tanks">
                        <WowRoleBadge role="tank" size="xs" />
                        {{ grp.tanks.length }}/{{ EVENT_GROUP_CAPS.tank }}
                      </span>
                      <span class="inline-flex items-center gap-1" title="Healers">
                        <WowRoleBadge role="healer" size="xs" />
                        {{ grp.healers.length }}/{{ EVENT_GROUP_CAPS.healer }}
                      </span>
                      <span class="inline-flex items-center gap-1" title="DPS">
                        <WowRoleBadge role="dps" size="xs" />
                        {{ grp.dps.length }}/{{ EVENT_GROUP_CAPS.dps }}
                      </span>
                    </span>
                  </div>

                  <ul v-if="grp.members.length > 0" class="mt-2 space-y-1.5">
                    <li
                      v-for="s in grp.members"
                      :key="s.id"
                      class="flex items-center justify-between gap-2 text-xs"
                    >
                      <div class="flex min-w-0 items-center gap-1.5">
                        <WowRoleBadge :role="s.role" size="sm" />
                        <RouterLink
                          :to="characterSheetPath(s.character_key || s.character_name)"
                          class="truncate font-semibold hover:underline"
                          :class="s.class_name ? wowClassColorClass(s.class_name) : 'text-[#f3ede0]'"
                        >
                          {{ s.character_name }}
                        </RouterLink>
                      </div>
                      <span
                        v-if="s.is_streaming"
                        class="inline-flex shrink-0 items-center gap-1 rounded-full border border-[#e80088]/50 bg-[#e80088]/20 px-2 py-0.5 text-[10px] font-bold text-[#ff84cb]"
                        title="Estará transmitiendo en stream"
                      >
                        <Radio class="h-2.5 w-2.5" aria-hidden="true" />
                        Stream
                      </span>
                    </li>
                  </ul>
                  <p v-else class="mt-1.5 text-[11px] italic text-[#8d98b5]">
                    Sin anotados todavía. ¡Sé el primero en sumarte!
                  </p>
                </div>
              </div>
            </template>

            <!-- CONTENIDO PETICIÓN DE RECURSO -->
            <template v-else>
              <div class="mt-3 flex items-start justify-between gap-2">
                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <h3 class="font-display text-lg font-bold text-[#f3ede0]">
                      {{
                        (post.items?.length || 0) > 1
                          ? `Pedido de ${post.items.length} recursos`
                          : `${post.quantity_total} × ${post.item_name}`
                      }}
                    </h3>
                    <a
                      v-if="(post.items?.length || 0) <= 1 && post.item_id > 0"
                      :href="wowheadItemUrl(post.item_id)"
                      target="_blank"
                      rel="noopener noreferrer"
                      :aria-label="`Ver ${post.item_name} en Wowhead`"
                      class="inline-flex items-center text-[#9da7c0] transition hover:text-[#ebd074]"
                      title="Ver en Wowhead Forever"
                    >
                      <ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
                    </a>
                  </div>

                  <!-- Lista detallada cuando el pedido tiene múltiples recursos -->
                  <ul
                    v-if="(post.items?.length || 0) > 1"
                    class="mt-2.5 space-y-1.5 rounded-xl border border-white/10 bg-black/25 p-2.5 text-xs"
                  >
                    <li
                      v-for="(it, idx) in post.items"
                      :key="`${post.id}-it-${idx}`"
                      class="flex items-center justify-between gap-2"
                    >
                      <div class="flex min-w-0 items-center gap-1.5">
                        <span
                          class="font-mono text-[11px] font-bold tabular-nums"
                          :class="
                            it.quantity_delivered >= it.quantity_total
                              ? 'text-emerald-300'
                              : 'text-[#ebd074]'
                          "
                        >
                          {{ it.quantity_delivered }}/{{ it.quantity_total }}
                        </span>
                        <a
                          v-if="it.item_id > 0"
                          :href="wowheadItemUrl(it.item_id)"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="truncate font-medium text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                          :class="it.quantity_delivered >= it.quantity_total ? 'line-through opacity-65' : ''"
                        >
                          {{ it.item_name }}
                        </a>
                        <span
                          v-else
                          class="truncate font-medium text-[#f3ede0]"
                          :class="it.quantity_delivered >= it.quantity_total ? 'line-through opacity-65' : ''"
                        >
                          {{ it.item_name }}
                        </span>
                      </div>
                      <WowMoney
                        v-if="it.unit_cod_copper > 0"
                        :copper="
                          it.unit_cod_copper *
                          Math.max(0, it.quantity_total - it.quantity_delivered || it.quantity_total)
                        "
                        size="xs"
                        class="shrink-0 text-[#c9d1e4]"
                      />
                    </li>
                  </ul>

                  <p v-if="post.description" class="mt-1.5 text-xs leading-relaxed text-[#b7c0d8]">
                    {{ post.description }}
                  </p>
                  <div
                    v-if="post.tagged_crafters?.length"
                    class="mt-2 flex flex-wrap items-center gap-1.5"
                  >
                    <span class="text-[10px] font-semibold text-[#9da7c0]">Artesanos:</span>
                    <RouterLink
                      v-for="cr in post.tagged_crafters"
                      :key="cr.name_key || cr.name"
                      :to="characterSheetPath(cr.name_key || cr.name)"
                      class="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-0.5 text-[10px] font-semibold text-[#f7e29c] transition hover:border-[#ebd074] hover:bg-[#d4af37]/25"
                    >
                      @{{ cr.name }}
                    </RouterLink>
                  </div>
                </div>
              </div>

              <!-- Barra de progreso de entrega -->
              <div class="mt-3.5 space-y-1.5">
                <div class="flex items-center justify-between text-[11px]">
                  <span class="font-semibold text-[#c9d1e4]">
                    Entregado:
                    <strong class="font-mono text-[#ebd074] tabular-nums">
                      {{ post.quantity_delivered }} / {{ post.quantity_total }}
                    </strong>
                  </span>
                  <span
                    class="font-semibold"
                    :class="postRemaining(post) === 0 ? 'text-emerald-300' : 'text-[#9da7c0]'"
                  >
                    {{
                      postRemaining(post) === 0
                        ? '100% cubierto'
                        : `Faltan ${postRemaining(post)} u.`
                    }}
                  </span>
                </div>
                <div class="h-2 overflow-hidden rounded-full bg-white/10">
                  <div
                    class="h-full rounded-full transition-all duration-300"
                    :class="
                      post.status === 'completed'
                        ? 'bg-emerald-400'
                        : 'bg-gradient-to-r from-[#c89d28] to-[#ebd074]'
                    "
                    :style="{ width: `${postProgressPercent(post)}%` }"
                  />
                </div>
              </div>

              <!-- Caja de precio Contra Reembolso (-50% Hermandad) -->
              <div
                v-if="(post.total_cod_copper ?? post.unit_cod_copper) > 0"
                class="mt-3.5 rounded-xl border border-[#d4af37]/25 bg-[#090e1c]/85 p-3 text-xs"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[#9da7c0]">
                    C.O.D. {{ postRemaining(post) > 0 ? 'por lo restante' : 'total' }} (-50%):
                  </span>
                  <WowMoney
                    :copper="
                      postRemaining(post) > 0
                        ? (post.remaining_cod_copper ?? post.unit_cod_copper * postRemaining(post))
                        : (post.total_cod_copper ?? post.unit_cod_copper * post.quantity_total)
                    "
                    class="font-bold text-[#ebd074]"
                  />
                </div>
                <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#7f8aa8]">
                  <span v-if="(post.items?.length || 0) <= 1 && post.unit_cod_copper > 0">
                    <WowMoney :copper="post.unit_cod_copper" size="xs" /> c/u
                  </span>
                  <span v-else>
                    Suma de {{ post.items?.length || 1 }} recursos
                  </span>
                  <span class="line-through opacity-75">
                    Subasta:
                    <WowMoney
                      :copper="
                        postRemaining(post) > 0
                          ? (post.remaining_ah_copper ?? post.unit_ah_copper * postRemaining(post))
                          : (post.total_ah_copper ?? post.unit_ah_copper * post.quantity_total)
                      "
                      size="xs"
                    />
                  </span>
                </div>
              </div>

              <!-- Historial de entregas parciales/totales -->
              <div
                v-if="post.contributions?.length"
                class="mt-3 space-y-1 rounded-xl border border-white/8 bg-black/20 px-3 py-2 text-[11px]"
              >
                <p class="font-semibold text-[#ebd074]">Envíos registrados:</p>
                <ul class="space-y-0.5 text-[#c3cbe0]">
                  <li
                    v-for="c in post.contributions"
                    :key="c.id"
                    class="flex items-center justify-between gap-2"
                  >
                    <span class="truncate">
                      <strong class="text-[#f3ede0]">{{ c.contributor_name }}</strong>
                      · {{ c.quantity }} u.
                    </span>
                    <WowMoney
                      v-if="c.cod_total_copper > 0"
                      :copper="c.cod_total_copper"
                      size="xs"
                      class="shrink-0 text-[#ebd074]"
                    />
                  </li>
                </ul>
              </div>
            </template>
          </div>

          <!-- Pie de tarjeta: Autor / Destinatario + Acción -->
          <div
            class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3"
          >
            <div class="flex min-w-0 items-center gap-2">
              <img
                v-if="post.author_avatar"
                :src="post.author_avatar"
                :alt="post.recipient_character || post.author_name"
                width="28"
                height="28"
                loading="lazy"
                decoding="async"
                class="h-7 w-7 shrink-0 rounded-full border border-[#d4af37]/45 object-cover"
              />
              <span
                v-else
                class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/40 bg-[#19243d] font-display text-[10px] font-bold text-[#ebd074]"
              >
                {{ (post.recipient_character || post.author_name || 'SB').slice(0, 2).toUpperCase() }}
              </span>
              <div class="min-w-0 leading-tight">
                <p class="text-[10px] text-[#8d98b5]">
                  {{ post.type === 'event' ? 'Convoca' : 'Enviar correo a' }}
                </p>
                <RouterLink
                  :to="characterSheetPath(post.recipient_character || post.author_name)"
                  class="block truncate font-display text-xs font-bold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                >
                  {{ post.recipient_character || post.author_name }}
                </RouterLink>
              </div>
            </div>

            <!-- Botones de acción para EVENTOS -->
            <template v-if="post.type === 'event'">
              <div v-if="auth.isMember" class="flex items-center gap-1.5">
                <button
                  type="button"
                  class="inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs font-semibold transition"
                  :class="mySignupFor(post) ? 'btn-outline-gold' : 'btn-gold'"
                  @click="openSignupModal(post)"
                >
                  <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                  {{ mySignupFor(post) ? `Grupo ${mySignupFor(post).group_number} · Editar` : 'Participar' }}
                </button>
                <button
                  v-if="mySignupFor(post)"
                  type="button"
                  class="rounded-xl border border-rose-500/40 p-1.5 text-rose-300 transition hover:bg-rose-500/15"
                  aria-label="Cancelar participación"
                  title="Cancelar asistencia"
                  @click="cancelSignup(post)"
                >
                  <UserMinus class="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
              <RouterLink
                v-else
                to="/acceso"
                class="btn-outline-gold shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
              >
                Ingresar para anotarme
              </RouterLink>
            </template>

            <!-- Botones de acción para PETICIONES -->
            <template v-else-if="post.status === 'open'">
              <button
                v-if="auth.isMember"
                type="button"
                class="btn-gold inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
                @click="openFulfillModal(post)"
              >
                <Mail class="h-3.5 w-3.5" aria-hidden="true" />
                Tomar petición
              </button>
              <RouterLink
                v-else
                to="/acceso"
                class="btn-outline-gold shrink-0 rounded-xl px-3 py-1.5 text-[11px] font-semibold"
              >
                Ingresar para entregar
              </RouterLink>
            </template>

            <span
              v-else
              class="inline-flex items-center gap-1 rounded-full border border-emerald-400/40 bg-emerald-500/15 px-2.5 py-1 text-[11px] font-bold text-emerald-300"
            >
              <Check class="h-3.5 w-3.5" aria-hidden="true" />
              Entregado
            </span>
          </div>
        </article>
      </div>
    </div>

    <!-- ======================================================
         MODAL 1: PUBLICAR PETICIÓN DE RECURSO (24/48/72 HS · -50% C.O.D.)
         ====================================================== -->
    <div
      v-if="showRequestModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Nueva petición de recurso"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <div>
            <h3 class="font-display text-xl font-bold text-[#ebd074]">Pedir Recursos a la Hermandad</h3>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              Armá tu lista de recursos (1 o varios) · Se calcula el total Contra Reembolso (-50% Hermandad).
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="showRequestModal = false"
          >
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form class="mt-5 space-y-4" @submit.prevent="submitRequest">
          <!-- Buscador de recurso del catálogo -->
          <div>
            <label for="board-item-search" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Buscar recurso (menas, hierbas, telas, cueros, polvos…)
            </label>
            <div class="relative">
              <Search
                class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8aa8]"
                aria-hidden="true"
              />
              <input
                id="board-item-search"
                v-model="itemSearch"
                type="search"
                placeholder="Ej: Mena de cobre, Paño de lino, Flor de paz…"
                class="grimorio-input py-2 pl-9 text-xs"
              />
            </div>

            <div class="mt-2 flex max-h-36 flex-wrap gap-1.5 overflow-y-auto pr-1">
              <button
                v-for="item in filteredCatalogItems"
                :key="item.id"
                type="button"
                class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
                :class="
                  !customItemMode && selectedCatalogItem?.id === item.id
                    ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                    : 'border-white/10 bg-[#0b1020] text-[#c3cbe0] hover:border-[#d4af37]/45'
                "
                @click="selectCatalogItem(item)"
              >
                {{ item.name }}
              </button>
              <button
                type="button"
                class="rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition"
                :class="
                  customItemMode
                    ? 'border-[#e80088] bg-[#e80088]/20 text-[#ff8ed0]'
                    : 'border-dashed border-white/20 bg-transparent text-[#9da7c0] hover:border-[#ebd074]'
                "
                @click="enableCustomItem"
              >
                + Otro recurso…
              </button>
            </div>
          </div>

          <div v-if="customItemMode">
            <label for="board-custom-name" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Nombre del recurso o receta *
            </label>
            <input
              id="board-custom-name"
              v-model="requestForm.item_name"
              type="text"
              :required="requestItems.length === 0"
              minlength="2"
              maxlength="80"
              placeholder="Ej: Citrino, Mochila de paño de seda…"
              class="grimorio-input"
            />
          </div>

          <!-- Cantidad + Botón "+ Agregar a la lista" -->
          <div class="rounded-xl border border-white/10 bg-[#0b1020]/70 p-3.5">
            <div class="flex flex-wrap items-end justify-between gap-3">
              <div class="min-w-[140px] flex-1">
                <label for="board-qty" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Cantidad para «{{ requestForm.item_name || 'recurso' }}»
                </label>
                <div class="flex items-center gap-2">
                  <input
                    id="board-qty"
                    v-model.number="requestForm.quantity_total"
                    type="number"
                    min="1"
                    max="9999"
                    :required="requestItems.length === 0"
                    class="grimorio-input w-24 py-1.5 text-center font-mono text-xs tabular-nums"
                  />
                  <div class="flex flex-wrap gap-1">
                    <button
                      v-for="preset in [1, 5, 10, 20, 40]"
                      :key="preset"
                      type="button"
                      class="rounded-md border border-white/12 bg-white/5 px-2 py-1 text-[10px] font-semibold text-[#c9d1e4] hover:border-[#ebd074]"
                      @click="requestForm.quantity_total = preset"
                    >
                      {{ preset }}
                    </button>
                  </div>
                </div>
              </div>

              <button
                type="button"
                class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-bold"
                @click="addCurrentItemToList"
              >
                <Plus class="h-3.5 w-3.5" aria-hidden="true" />
                Agregar a la lista
              </button>
            </div>

            <!-- Ajuste opcional de precio unitario AH para este ítem -->
            <div class="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-2 text-[11px]">
              <span class="text-[#9da7c0]">
                Subtotal ítem (-50% C.O.D.):
                <WowMoney :copper="requestPricing.totalCodCopper" size="xs" class="ml-1 font-bold text-[#ebd074]" />
              </span>
              <button
                v-if="!customItemMode"
                type="button"
                class="font-semibold text-[#9da7c0] underline hover:text-[#ebd074]"
                @click="manualPriceOverride = !manualPriceOverride"
              >
                {{ manualPriceOverride ? 'Precio Subasta auto' : 'Ajustar precio AH' }}
              </button>
            </div>

            <div
              v-if="customItemMode || manualPriceOverride"
              class="mt-2 grid grid-cols-3 gap-2"
            >
              <div>
                <label for="price-g" class="block text-[10px] text-[#9da7c0]">Oro (c/u AH)</label>
                <input
                  id="price-g"
                  v-model.number="requestForm.gold"
                  type="number"
                  min="0"
                  max="9999"
                  class="grimorio-input py-1 text-xs"
                />
              </div>
              <div>
                <label for="price-s" class="block text-[10px] text-[#9da7c0]">Plata (c/u AH)</label>
                <input
                  id="price-s"
                  v-model.number="requestForm.silver"
                  type="number"
                  min="0"
                  max="99"
                  class="grimorio-input py-1 text-xs"
                />
              </div>
              <div>
                <label for="price-c" class="block text-[10px] text-[#9da7c0]">Cobre (c/u AH)</label>
                <input
                  id="price-c"
                  v-model.number="requestForm.copper"
                  type="number"
                  min="0"
                  max="99"
                  class="grimorio-input py-1 text-xs"
                />
              </div>
            </div>
          </div>

          <!-- LISTA VISIBLE DE RECURSOS SELECCIONADOS -->
          <div class="rounded-xl border border-[#d4af37]/35 bg-[#090e1c]/90 p-3.5">
            <div class="flex items-center justify-between gap-2">
              <span class="inline-flex items-center gap-1.5 text-xs font-bold text-[#ebd074]">
                <Package class="h-3.5 w-3.5" aria-hidden="true" />
                Lista de recursos del pedido ({{ requestItems.length }})
              </span>
              <span class="text-[10px] text-[#9da7c0]">
                {{
                  requestItems.length > 0
                    ? `${cartSummary.totalUnits} uds. en total`
                    : 'Tocá «Agregar a la lista» para sumar varios'
                }}
              </span>
            </div>

            <ul v-if="requestItems.length > 0" class="mt-2.5 max-h-44 space-y-1.5 overflow-y-auto pr-1">
              <li
                v-for="(item, idx) in requestItems"
                :key="`${item.item_id}-${item.item_name}-${idx}`"
                class="flex items-center justify-between gap-2 rounded-lg border border-white/10 bg-[#11192d]/85 px-2.5 py-1.5 text-xs"
              >
                <div class="flex min-w-0 items-center gap-2">
                  <input
                    v-model.number="item.quantity_total"
                    type="number"
                    min="1"
                    max="9999"
                    :aria-label="`Cantidad de ${item.item_name}`"
                    class="w-16 rounded-md border border-white/15 bg-[#0b1020] px-1.5 py-0.5 text-center font-mono text-xs font-bold text-[#ebd074] tabular-nums"
                  />
                  <span class="truncate font-semibold text-[#f3ede0]">{{ item.item_name }}</span>
                </div>
                <div class="flex shrink-0 items-center gap-2">
                  <WowMoney
                    v-if="item.unit_cod_copper > 0"
                    :copper="item.unit_cod_copper * Math.max(1, Number(item.quantity_total) || 1)"
                    size="xs"
                    class="font-semibold text-[#ebd074]"
                  />
                  <button
                    type="button"
                    class="rounded-md p-1 text-rose-300 transition hover:bg-rose-500/15"
                    :aria-label="`Quitar ${item.item_name} de la lista`"
                    @click="removeRequestItem(idx)"
                  >
                    <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </li>
            </ul>

            <p v-else class="mt-2 rounded-lg border border-dashed border-white/12 px-3 py-2 text-[11px] text-[#9da7c0]">
              Todavía no agregaste ítems a la lista. Si publicás ahora se pedirá
              <strong class="text-[#f3ede0]">{{ requestForm.quantity_total || 1 }} × {{ requestForm.item_name || 'tu recurso' }}</strong>,
              o podés tocar <strong class="text-[#ebd074]">«+ Agregar a la lista»</strong> para sumar más recursos (ej. 20 Paños de lana + 10 Menas de cobre + 1 Citrino).
            </p>

            <!-- Total calculado para el envío final -->
            <div class="mt-3 space-y-1.5 border-t border-white/10 pt-2.5 text-xs">
              <div class="flex items-center justify-between text-[#9da7c0]">
                <span>Referencia Subasta ({{ cartSummary.count }} {{ cartSummary.count === 1 ? 'ítem' : 'ítems' }} · {{ cartSummary.totalUnits }} u.):</span>
                <WowMoney :copper="cartSummary.totalAhCopper" class="line-through opacity-80" />
              </div>
              <div class="flex items-center justify-between text-sm font-bold text-[#ebd074]">
                <span>Total envío final C.O.D. (-50%):</span>
                <WowMoney :copper="cartSummary.totalCodCopper" />
              </div>
              <p v-if="cartSummary.savedCopper > 0" class="text-[11px] text-emerald-300">
                Ahorrás <WowMoney :copper="cartSummary.savedCopper" size="xs" /> frente a la Subasta.
              </p>
            </div>
          </div>

          <!-- Artesanos de Starbomb que conocen esta receta (clic para etiquetar) -->
          <div
            v-if="searchingCrafters || displayCrafterOptions.length > 0"
            class="rounded-xl border border-[#d4af37]/30 bg-[#0b1020]/80 p-3"
          >
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#ebd074]">
                Artesanos de Starbomb con esta receta
              </span>
              <span class="text-[10px] text-[#9da7c0]">
                {{
                  searchingCrafters
                    ? 'Buscando…'
                    : taggedCrafters.length > 0
                      ? `${taggedCrafters.length} etiquetado${taggedCrafters.length === 1 ? '' : 's'}`
                      : 'Clic para etiquetar'
                }}
              </span>
            </div>

            <div v-if="displayCrafterOptions.length > 0" class="mt-2 flex flex-wrap gap-1.5">
              <button
                v-for="cr in displayCrafterOptions"
                :key="cr.name_key || cr.name"
                type="button"
                class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-semibold transition"
                :class="
                  isCrafterTagged(cr.name_key || cr.name)
                    ? 'border-[#ebd074] bg-[#d4af37]/22 text-[#fff1b8]'
                    : 'border-white/12 bg-[#11192d] text-[#c3cbe0] hover:border-[#d4af37]/50'
                "
                @click="toggleTaggedCrafter(cr)"
              >
                <Check
                  v-if="isCrafterTagged(cr.name_key || cr.name)"
                  class="h-3 w-3 text-[#ebd074]"
                  aria-hidden="true"
                />
                <span :class="cr.class_name ? wowClassColorClass(cr.class_name) : ''">
                  @{{ cr.name }}
                </span>
                <span v-if="cr.profession_name" class="text-[10px] font-normal text-[#9da7c0]">
                  · {{ cr.profession_name }}
                </span>
              </button>
            </div>
          </div>

          <!-- Destinatario + Duración -->
          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label for="board-recipient" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                Personaje que recibe el correo *
              </label>
              <input
                id="board-recipient"
                v-model="requestForm.recipient_character"
                type="text"
                required
                maxlength="40"
                placeholder="Ej: Yolucho Portuano"
                class="grimorio-input"
              />
            </div>

            <div>
              <span class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                Duración en el tablón
              </span>
              <div class="grid grid-cols-3 gap-1.5" role="radiogroup" aria-label="Duración de la petición">
                <button
                  v-for="hrs in BOARD_DURATION_OPTIONS"
                  :key="hrs"
                  type="button"
                  role="radio"
                  :aria-checked="requestForm.duration_hours === hrs"
                  class="rounded-xl border px-2 py-2 text-center text-xs font-bold transition"
                  :class="
                    requestForm.duration_hours === hrs
                      ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                      : 'border-white/10 bg-[#0b1020] text-[#b7c0d8] hover:border-[#d4af37]/45'
                  "
                  @click="requestForm.duration_hours = hrs"
                >
                  {{ hrs }} hs
                </button>
              </div>
            </div>
          </div>

          <div>
            <label for="board-note" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Nota breve (opcional)
            </label>
            <input
              id="board-note"
              v-model="requestForm.description"
              type="text"
              maxlength="280"
              placeholder="Ej: Para subir Herrería antes de la mazmorra de hoy"
              class="grimorio-input"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="showRequestModal = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="submittingRequest"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
            >
              {{ submittingRequest ? 'Publicando…' : `Clavar en el Tablón (${requestForm.duration_hours} hs)` }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ======================================================
         MODAL 2: PARTICIPAR EN EVENTO (ROL AUTO + STREAM + GRUPOS)
         ====================================================== -->
    <div
      v-if="signupTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Participar en evento de hermandad"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <div>
            <h3 class="font-display text-xl font-bold text-[#ebd074]">Participar del Evento</h3>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              {{ signupTarget.title }}
              <template v-if="eventDisplayTime(signupTarget)"> · {{ eventDisplayTime(signupTarget) }}</template>
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="signupTarget = null"
          >
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form class="mt-5 space-y-4" @submit.prevent="submitSignup">
          <!-- Personaje y Rol automático -->
          <div>
            <label for="signup-char" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Personaje con el que participás
            </label>
            <select
              v-if="myRosterChars.length > 0"
              id="signup-char"
              :value="signupForm.character_name"
              class="grimorio-input text-xs"
              @change="handleSignupCharacterChange($event.target.value)"
            >
              <option v-for="c in myRosterChars" :key="c.name_key" :value="c.name">
                {{ c.name }}{{ c.level > 0 ? ` (Nv. ${c.level}` : ' (' }}{{ c.class_name ? ` ${c.class_name}` : '' }}{{ c.role ? ` · ${roleLabel(c.role)}` : '' }})
              </option>
            </select>
            <input
              v-else
              id="signup-char"
              v-model="signupForm.character_name"
              type="text"
              required
              maxlength="40"
              class="grimorio-input"
            />
          </div>

          <!-- Rol detectado automáticamente desde la Armería (con opción de cambiar si va de off-spec) -->
          <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-3.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#c9d1e4]">Rol asignado</span>
              <span class="inline-flex items-center gap-1.5 font-display text-xs font-bold text-[#ebd074]">
                <WowRoleBadge :role="effectiveSignupRole" size="sm" />
                {{ roleLabel(effectiveSignupRole) }}
                <template v-if="selectedSignupChar?.spec_name">
                  · {{ selectedSignupChar.spec_name }}
                </template>
              </span>
            </div>
            <p v-if="selectedSignupChar?.role" class="mt-1 text-[11px] text-emerald-300">
              Detectado automáticamente desde la Armería de {{ selectedSignupChar.name }} (podés ajustarlo abajo si vas de off-spec).
            </p>
            <div class="mt-2.5 grid grid-cols-3 gap-2">
              <button
                v-for="r in ['tank', 'healer', 'dps']"
                :key="r"
                type="button"
                class="inline-flex items-center justify-center gap-1.5 rounded-lg border px-2 py-1.5 text-xs font-semibold transition"
                :class="
                  effectiveSignupRole === r
                    ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                    : 'border-white/10 bg-[#0d1324] text-[#9da7c0] hover:border-[#d4af37]/45'
                "
                @click="handleSignupRoleChange(r)"
              >
                <WowRoleBadge :role="r" size="sm" />
                {{ roleLabel(r) }}
              </button>
            </div>
          </div>

          <!-- Pregunta obligatoria: ¿Vas a estar en stream? -->
          <div>
            <span class="mb-1.5 block text-xs font-semibold text-[#c9d1e4]">
              ¿Vas a estar en stream?
            </span>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="¿Vas a estar en stream?">
              <button
                type="button"
                role="radio"
                :aria-checked="signupForm.is_streaming === true"
                class="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition"
                :class="
                  signupForm.is_streaming
                    ? 'border-[#e80088] bg-[#e80088]/20 text-[#ff8ed0]'
                    : 'border-white/10 bg-[#0b1020] text-[#b7c0d8] hover:border-[#e80088]/45'
                "
                @click="signupForm.is_streaming = true"
              >
                <Radio class="h-4 w-4" aria-hidden="true" />
                Sí, en stream
              </button>
              <button
                type="button"
                role="radio"
                :aria-checked="signupForm.is_streaming === false"
                class="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition"
                :class="
                  !signupForm.is_streaming
                    ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c]'
                    : 'border-white/10 bg-[#0b1020] text-[#b7c0d8] hover:border-[#d4af37]/45'
                "
                @click="signupForm.is_streaming = false"
              >
                No
              </button>
            </div>
          </div>

          <!-- Elección de Grupo (1 Tank · 3 DPS · 1 Healer — auto-crea Grupo 2 si está lleno) -->
          <div>
            <span class="mb-1.5 block text-xs font-semibold text-[#c9d1e4]">
              Elegí tu grupo (cupo {{ roleLabel(effectiveSignupRole) }}: máx. {{ EVENT_GROUP_CAPS[effectiveSignupRole] }} por grupo)
            </span>
            <div class="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <button
                v-for="g in signupGroupState.selectableGroups"
                :key="g.groupNumber"
                type="button"
                :disabled="!g.hasSlot"
                class="rounded-xl border px-3 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-45"
                :class="
                  signupForm.group_number === g.groupNumber && g.hasSlot
                    ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                    : 'border-white/10 bg-[#0b1020] text-[#c9d1e4] hover:border-[#d4af37]/45'
                "
                @click="signupForm.group_number = g.groupNumber"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="font-display text-xs font-bold">
                    Grupo {{ g.groupNumber }}
                  </span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                    :class="
                      g.isNew
                        ? 'bg-[#e80088]/20 text-[#ff84cb]'
                        : g.hasSlot
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-rose-500/15 text-rose-300'
                    "
                  >
                    {{ g.isNew ? 'Nuevo grupo' : g.hasSlot ? 'Con cupo' : 'Lleno' }}
                  </span>
                </div>
                <p class="mt-0.5 text-[11px] opacity-80">
                  {{ roleLabel(effectiveSignupRole) }}: {{ g.taken }}/{{ g.cap }} · Integrantes: {{ g.total }}/5
                </p>
              </button>
            </div>
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="signupTarget = null"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="submittingSignup"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
            >
              {{ submittingSignup ? 'Guardando…' : `Confirmar en Grupo ${signupForm.group_number}` }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ======================================================
         MODAL 3: TOMAR / ENTREGAR PETICIÓN (TOTAL O PARCIAL)
         ====================================================== -->
    <div
      v-if="fulfillTarget"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Tomar petición de recurso"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <div>
            <h3 class="font-display text-xl font-bold text-[#ebd074]">Tomar Petición</h3>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              {{ fulfillTarget.item_name }} para
              <strong class="text-[#f3ede0]">{{ fulfillTarget.recipient_character || fulfillTarget.author_name }}</strong>
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="fulfillTarget = null"
          >
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form class="mt-5 space-y-4" @submit.prevent="submitFulfill">
          <!-- Multi-ítem: elegir cuántas unidades de cada recurso se envían -->
          <div v-if="fulfillIsMultiItem" class="space-y-2.5">
            <div class="flex items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#c9d1e4]">
                Elegí qué recursos podés enviar
              </span>
              <div class="flex gap-1.5">
                <button
                  type="button"
                  class="rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/15 px-2 py-0.5 text-[10px] font-semibold text-[#ebd074] hover:bg-[#d4af37]/25"
                  @click="setAllFulfillDeliveries('all')"
                >
                  Todo
                </button>
                <button
                  type="button"
                  class="rounded-lg border border-white/12 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#c9d1e4] hover:border-white/30"
                  @click="setAllFulfillDeliveries('none')"
                >
                  Limpiar
                </button>
              </div>
            </div>

            <ul class="max-h-56 space-y-1.5 overflow-y-auto pr-1">
              <li
                v-for="d in fulfillForm.deliveries"
                :key="d.index"
                class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1020]/80 px-3 py-2 text-xs"
                :class="d.remaining === 0 ? 'opacity-50' : ''"
              >
                <div class="min-w-0">
                  <p class="truncate font-semibold text-[#f3ede0]">{{ d.item_name }}</p>
                  <p class="text-[10px] text-[#9da7c0]">
                    {{ d.remaining === 0 ? 'Ya cubierto' : `Faltan ${d.remaining} u.` }}
                    <template v-if="d.unit_cod_copper > 0 && d.remaining > 0">
                      · <WowMoney :copper="d.unit_cod_copper" size="xs" /> c/u
                    </template>
                  </p>
                </div>
                <input
                  v-model.number="d.quantity"
                  type="number"
                  min="0"
                  :max="d.remaining"
                  :disabled="d.remaining === 0"
                  :aria-label="`Cantidad a enviar de ${d.item_name}`"
                  class="grimorio-input w-20 py-1 text-center font-mono text-xs font-bold tabular-nums"
                />
              </li>
            </ul>
          </div>

          <!-- Ítem único: selector simple -->
          <div v-else>
            <label for="fulfill-qty" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              ¿Cuántas unidades podés entregar? (Quedan {{ fulfillRemaining }} de {{ fulfillTarget.quantity_total }})
            </label>
            <input
              id="fulfill-qty"
              v-model.number="fulfillForm.quantity"
              type="number"
              min="1"
              :max="fulfillRemaining"
              required
              class="grimorio-input"
            />
            <div class="mt-2 flex flex-wrap gap-1.5">
              <button
                v-if="fulfillRemaining >= 4"
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#c9d1e4] hover:border-[#ebd074]"
                @click="fulfillForm.quantity = Math.max(1, Math.floor(fulfillRemaining / 4))"
              >
                25% ({{ Math.max(1, Math.floor(fulfillRemaining / 4)) }})
              </button>
              <button
                v-if="fulfillRemaining >= 2"
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-semibold text-[#c9d1e4] hover:border-[#ebd074]"
                @click="fulfillForm.quantity = Math.max(1, Math.floor(fulfillRemaining / 2))"
              >
                Mitad ({{ Math.max(1, Math.floor(fulfillRemaining / 2)) }})
              </button>
              <button
                type="button"
                class="rounded-lg border border-[#d4af37]/45 bg-[#d4af37]/15 px-2.5 py-1 text-[11px] font-semibold text-[#ebd074] hover:bg-[#d4af37]/25"
                @click="fulfillForm.quantity = fulfillRemaining"
              >
                Todo ({{ fulfillRemaining }})
              </button>
            </div>
          </div>

          <div>
            <label for="fulfill-char" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Tu personaje que envía el correo
            </label>
            <input
              id="fulfill-char"
              v-model="fulfillForm.contributor_name"
              type="text"
              required
              maxlength="40"
              class="grimorio-input"
            />
          </div>

          <!-- Instrucciones exactas de Contra Reembolso (C.O.D.) -->
          <div class="rounded-xl border border-[#ebd074]/40 bg-[#0b1020]/85 p-4 space-y-2 text-xs">
            <div class="flex items-center gap-1.5 font-display text-xs font-bold tracking-wider text-[#ebd074] uppercase">
              <Mail class="h-4 w-4" aria-hidden="true" />
              Resumen para Correo Contra Reembolso (C.O.D.)
            </div>
            <div class="flex items-center justify-between text-[#c9d1e4]">
              <span>Enviar a:</span>
              <strong class="text-[#f3ede0]">{{ fulfillTarget.recipient_character || fulfillTarget.author_name }}</strong>
            </div>
            <div class="flex items-start justify-between gap-3 text-[#c9d1e4]">
              <span class="shrink-0">Adjuntar:</span>
              <strong class="text-right text-[#f3ede0]">
                <template v-if="fulfillIsMultiItem">
                  {{
                    fulfillForm.deliveries
                      .filter((d) => Number(d.quantity) > 0)
                      .map((d) => `${d.quantity}× ${d.item_name}`)
                      .join(', ') || 'Ningún ítem seleccionado'
                  }}
                </template>
                <template v-else>
                  {{ fulfillForm.quantity || 1 }} × {{ fulfillTarget.item_name }}
                </template>
              </strong>
            </div>
            <div
              v-if="fulfillCodTotal > 0"
              class="flex items-center justify-between border-t border-white/10 pt-2 text-sm font-bold text-[#ebd074]"
            >
              <span>Monto C.O.D. (-50% Hermandad):</span>
              <WowMoney :copper="fulfillCodTotal" />
            </div>
            <p v-if="fulfillAhTotal > 0" class="text-[11px] text-[#8d98b5]">
              Precio normal en Subasta: <WowMoney :copper="fulfillAhTotal" size="xs" class="line-through" />
            </p>
          </div>

          <div>
            <label for="fulfill-note" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Nota (opcional)
            </label>
            <input
              id="fulfill-note"
              v-model="fulfillForm.note"
              type="text"
              maxlength="140"
              placeholder="Ej: ¡Ya te lo mandé por correo!"
              class="grimorio-input"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="fulfillTarget = null"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="submittingFulfill || fulfillSelectedUnits < 1"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
            >
              {{
                submittingFulfill
                  ? 'Registrando…'
                  : fulfillSelectedUnits >= fulfillRemaining
                    ? 'Confirmar y Sellar ENTREGADO'
                    : `Confirmar entrega (${fulfillSelectedUnits} u.)`
              }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ======================================================
         MODAL 4: NUEVO EVENTO OFICIAL (FECHA REAL · CIERRA AL DÍA SIGUIENTE 00:00)
         ====================================================== -->
    <div
      v-if="showEventModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Convocar evento oficial de la hermandad"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <div>
            <h3 class="font-display text-xl font-bold text-[#ebd074]">Convocar Evento de Hermandad</h3>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              Sin límite de 24 hs previas · Se cierra automáticamente a las 00:00 hs del día siguiente al evento.
            </p>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="showEventModal = false"
          >
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <form class="mt-5 space-y-4" @submit.prevent="submitEvent">
          <div>
            <label for="ev-title" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Título del evento *
            </label>
            <input
              id="ev-title"
              v-model="eventForm.title"
              type="text"
              required
              minlength="3"
              maxlength="100"
              placeholder="Ej: Expedición a Gnomeregan · Grupo Starbomb"
              class="grimorio-input"
            />
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label for="ev-date" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                Fecha del evento *
              </label>
              <input
                id="ev-date"
                v-model="eventForm.event_date"
                type="date"
                :min="todayLocalDateStr()"
                required
                class="grimorio-input"
              />
            </div>
            <div>
              <label for="ev-time" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                Hora (tu hora local)
              </label>
              <input
                id="ev-time"
                v-model="eventForm.event_time"
                type="time"
                class="grimorio-input"
              />
            </div>
          </div>

          <p
            v-if="eventForm.event_date"
            class="rounded-lg border border-[#d4af37]/30 bg-[#0b1020]/70 px-3 py-2 text-[11px] text-[#ebd074]"
          >
            Tu zona detectada: <strong>{{ localTimeZone }}</strong>. Cada miembro verá el horario convertido automáticamente a su propia hora local. Cierra el
            <strong>{{ nextDayCloseLabel(eventForm.event_date) }}</strong> (tu hora).
          </p>

          <div>
            <label for="ev-loc" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Punto de encuentro
            </label>
            <input
              id="ev-loc"
              v-model="eventForm.event_location"
              type="text"
              maxlength="90"
              placeholder="Ej: Taberna de Forjaz"
              class="grimorio-input"
            />
          </div>

          <div>
            <label for="ev-desc" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Detalles / Requisitos
            </label>
            <textarea
              id="ev-desc"
              v-model="eventForm.description"
              rows="4"
              maxlength="500"
              placeholder="Nivel sugerido, consumibles o trama de rol… Los miembros se anotan con rol automático (1 Tank, 3 DPS, 1 Healer)."
              class="grimorio-input"
            />
          </div>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="showEventModal = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="submittingEvent"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
            >
              {{ submittingEvent ? 'Publicando…' : 'Publicar Evento' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
