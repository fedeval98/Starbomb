<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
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
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import {
  BOARD_ITEMS,
  computeGuildCodPricing,
  formatTimeRemaining,
} from '@/lib/boardItems'
import { characterSheetPath, wowheadItemUrl } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'
import WowMoney from '@/components/WowMoney.vue'

const auth = useAuthStore()

const posts = ref([])
const ahPrices = ref({})
const loading = ref(true)
const error = ref('')
const statusMessage = ref('')
const activeFilter = ref('all') // 'all' | 'event' | 'request'
const nowMs = ref(Date.now())

// Modal: Nueva Petición de Recurso
const showRequestModal = ref(false)
const itemSearch = ref('')
const selectedCatalogItem = ref(BOARD_ITEMS[0])
const customItemMode = ref(false)
const manualPriceOverride = ref(false)
const requestForm = ref({
  item_name: BOARD_ITEMS[0].name,
  item_category: BOARD_ITEMS[0].category,
  quantity_total: 20,
  recipient_character: '',
  description: '',
  gold: 0,
  silver: 1,
  copper: 80,
})
const submittingRequest = ref(false)

// Modal: Nuevo Evento del Líder / Oficial
const showEventModal = ref(false)
const eventForm = ref({
  title: '',
  event_date_label: '',
  event_location: '',
  description: '',
})
const submittingEvent = ref(false)

// Modal: Tomar / Entregar Petición (total o parcial)
const fulfillTarget = ref(null)
const fulfillForm = ref({
  quantity: 1,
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

const fulfillRemaining = computed(() => {
  if (!fulfillTarget.value) return 0
  return Math.max(
    0,
    Number(fulfillTarget.value.quantity_total || 0) -
      Number(fulfillTarget.value.quantity_delivered || 0),
  )
})

const fulfillCodTotal = computed(() => {
  if (!fulfillTarget.value) return 0
  const qty = Math.max(1, Math.min(fulfillRemaining.value || 1, Math.floor(Number(fulfillForm.value.quantity) || 1)))
  return Math.max(0, Number(fulfillTarget.value.unit_cod_copper || 0)) * qty
})

const fulfillAhTotal = computed(() => {
  if (!fulfillTarget.value) return 0
  const qty = Math.max(1, Math.min(fulfillRemaining.value || 1, Math.floor(Number(fulfillForm.value.quantity) || 1)))
  return Math.max(0, Number(fulfillTarget.value.unit_ah_copper || 0)) * qty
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

function canDeletePost(post) {
  if (!auth.isMember || !auth.user) return false
  return auth.isAdmin || post.author_user_id === auth.user.id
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
  } catch (err) {
    error.value = err.message || 'No se pudo cargar el tablón de anuncios.'
  } finally {
    loading.value = false
  }
}

function selectCatalogItem(item) {
  selectedCatalogItem.value = item
  customItemMode.value = false
  manualPriceOverride.value = false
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
  requestForm.value.item_name = itemSearch.value.trim()
  requestForm.value.item_category = 'Encargo'
  requestForm.value.gold = 0
  requestForm.value.silver = 10
  requestForm.value.copper = 0
}

function openRequestModal() {
  error.value = ''
  itemSearch.value = ''
  selectCatalogItem(BOARD_ITEMS[0])
  requestForm.value.quantity_total = 20
  requestForm.value.recipient_character = auth.displayName || ''
  requestForm.value.description = ''
  showRequestModal.value = true
}

function openEventModal() {
  error.value = ''
  eventForm.value = {
    title: '',
    event_date_label: '',
    event_location: '',
    description: '',
  }
  showEventModal.value = true
}

function openFulfillModal(post) {
  error.value = ''
  fulfillTarget.value = post
  const rem = postRemaining(post)
  fulfillForm.value = {
    quantity: rem,
    contributor_name: auth.displayName || '',
    note: '',
  }
}

async function submitRequest() {
  submittingRequest.value = true
  error.value = ''
  try {
    await apiFetch('/api/board', {
      method: 'POST',
      body: {
        type: 'request',
        item_id: customItemMode.value ? 0 : selectedCatalogItem.value?.id || 0,
        item_name: requestForm.value.item_name,
        item_category: requestForm.value.item_category || 'Recurso',
        quantity_total: Number(requestForm.value.quantity_total),
        unit_ah_copper: requestUnitAhCopper.value,
        custom_price: customItemMode.value || manualPriceOverride.value,
        recipient_character: requestForm.value.recipient_character || auth.displayName,
        description: requestForm.value.description,
      },
    })
    showRequestModal.value = false
    flashStatus('Petición publicada en el Tablón por 24 hs (tarifa Hermandad -50% C.O.D.).')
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
    await apiFetch('/api/board', {
      method: 'POST',
      body: {
        type: 'event',
        title: eventForm.value.title,
        event_date_label: eventForm.value.event_date_label,
        event_location: eventForm.value.event_location,
        description: eventForm.value.description,
      },
    })
    showEventModal.value = false
    flashStatus('Evento oficial clavado en el Tablón por 24 hs.')
    await loadBoard(true)
  } catch (err) {
    error.value = err.message
  } finally {
    submittingEvent.value = false
  }
}

async function submitFulfill() {
  if (!fulfillTarget.value) return
  submittingFulfill.value = true
  error.value = ''
  try {
    const target = fulfillTarget.value
    const qty = Math.floor(Number(fulfillForm.value.quantity) || 0)
    const res = await apiFetch(`/api/board/${encodeURIComponent(target.id)}/fulfill`, {
      method: 'POST',
      body: {
        quantity: qty,
        contributor_name: fulfillForm.value.contributor_name || auth.displayName,
        note: fulfillForm.value.note,
      },
    })
    lastCodReceipt.value = {
      recipient: target.recipient_character || target.author_name,
      itemName: target.item_name,
      quantity: qty,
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

onMounted(() => {
  loadBoard()
  clockTimer = setInterval(() => {
    nowMs.value = Date.now()
  }, 60_000)
})

onUnmounted(() => {
  if (clockTimer) clearInterval(clockTimer)
})
</script>

<template>
  <section
    aria-label="Tablón de Anuncios de la Hermandad"
    class="mx-auto max-w-7xl px-4 pt-12 pb-4 sm:px-6 lg:px-8"
  >
    <div class="grimorio-panel relative overflow-hidden rounded-2xl p-6 sm:p-8">
      <!-- Encabezado del Tablón -->
      <div class="flex flex-col justify-between gap-4 border-b border-[var(--border-gold)] pb-5 lg:flex-row lg:items-end">
        <div>
          <p class="inline-flex items-center gap-2 text-[11px] font-bold tracking-[0.22em] text-[#ebd074] uppercase">
            <span class="h-1.5 w-1.5 rounded-full bg-[#e80088]" aria-hidden="true" />
            Tablón Oficial · Vigencia 24 hs · 50% OFF Hermandad
          </p>
          <h2 class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] sm:text-3xl">
            Tablón de Anuncios de la Hermandad
          </h2>
          <p class="mt-1 max-w-2xl text-sm text-[#9da7c0]">
            Eventos convocados por el Líder y peticiones de recursos entre miembros con cálculo automático de
            <strong class="text-[#ebd074]">Contra Reembolso (-50% sobre Subasta)</strong>.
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
            Ingresar para publicar o entregar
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
          Los anuncios duran 24 hs y se archivan automáticamente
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
              <strong class="text-[#ebd074]">{{ lastCodReceipt.quantity }} × {{ lastCodReceipt.itemName }}</strong>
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
          ¿Necesitás menas, hierbas, telas o encantamientos? Publicá una petición con 50% de descuento de hermandad para que un compañero te la envíe a Contra Reembolso.
        </p>
        <div v-if="auth.isMember" class="mt-4 flex flex-wrap justify-center gap-2">
          <button
            type="button"
            class="btn-gold inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs"
            @click="openRequestModal"
          >
            <Plus class="h-3.5 w-3.5" aria-hidden="true" />
            Publicar primera petición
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
                  title="Tiempo restante en el tablón (duración 24 hs)"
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

            <!-- CONTENIDO EVENTO OFICIAL -->
            <template v-if="post.type === 'event'">
              <h3 class="mt-3 font-display text-lg font-bold leading-snug text-[#f7e29c]">
                {{ post.title }}
              </h3>

              <div class="mt-2.5 flex flex-wrap gap-2 text-xs">
                <span
                  v-if="post.event_date_label"
                  class="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/30 bg-black/30 px-2.5 py-1 font-semibold text-[#ebd074]"
                >
                  <Calendar class="h-3.5 w-3.5" aria-hidden="true" />
                  {{ post.event_date_label }}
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
            </template>

            <!-- CONTENIDO PETICIÓN DE RECURSO -->
            <template v-else>
              <div class="mt-3 flex items-start justify-between gap-2">
                <div>
                  <div class="flex flex-wrap items-center gap-2">
                    <h3 class="font-display text-lg font-bold text-[#f3ede0]">
                      {{ post.quantity_total }} × {{ post.item_name }}
                    </h3>
                    <a
                      v-if="post.item_id > 0"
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
                  <p v-if="post.description" class="mt-1 text-xs leading-relaxed text-[#b7c0d8]">
                    {{ post.description }}
                  </p>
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
                v-if="post.unit_cod_copper > 0"
                class="mt-3.5 rounded-xl border border-[#d4af37]/25 bg-[#090e1c]/85 p-3 text-xs"
              >
                <div class="flex items-center justify-between gap-2">
                  <span class="text-[#9da7c0]">
                    C.O.D. {{ postRemaining(post) > 0 ? `por ${postRemaining(post)} rest.` : 'total' }} (-50%):
                  </span>
                  <WowMoney
                    :copper="
                      post.unit_cod_copper *
                      (postRemaining(post) > 0 ? postRemaining(post) : post.quantity_total)
                    "
                    class="font-bold text-[#ebd074]"
                  />
                </div>
                <div class="mt-1 flex items-center justify-between gap-2 text-[11px] text-[#7f8aa8]">
                  <span>
                    <WowMoney :copper="post.unit_cod_copper" size="xs" /> c/u
                  </span>
                  <span class="line-through opacity-75">
                    Subasta:
                    <WowMoney
                      :copper="
                        post.unit_ah_copper *
                        (postRemaining(post) > 0 ? postRemaining(post) : post.quantity_total)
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

            <template v-if="post.type === 'request' && post.status === 'open'">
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
              v-else-if="post.type === 'request' && post.status === 'completed'"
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
         MODAL 1: PUBLICAR PETICIÓN DE RECURSO (-50% C.O.D.)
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
            <h3 class="font-display text-xl font-bold text-[#ebd074]">Pedir Recurso a la Hermandad</h3>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              Dura 24 hs · Se calcula automáticamente el Contra Reembolso con 50% de descuento.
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
              Nombre del recurso *
            </label>
            <input
              id="board-custom-name"
              v-model="requestForm.item_name"
              type="text"
              required
              minlength="2"
              maxlength="80"
              placeholder="Ej: Mochila de paño de seda"
              class="grimorio-input"
            />
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label for="board-qty" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                Cantidad necesaria *
              </label>
              <input
                id="board-qty"
                v-model.number="requestForm.quantity_total"
                type="number"
                min="1"
                max="9999"
                required
                class="grimorio-input"
              />
              <div class="mt-1.5 flex gap-1.5">
                <button
                  v-for="preset in [10, 20, 40, 60]"
                  :key="preset"
                  type="button"
                  class="rounded-md border border-white/12 bg-white/5 px-2 py-0.5 text-[10px] font-semibold text-[#c9d1e4] hover:border-[#ebd074]"
                  @click="requestForm.quantity_total = preset"
                >
                  {{ preset }}
                </button>
              </div>
            </div>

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
          </div>

          <!-- Ajuste opcional del precio de Subasta unitario -->
          <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-3.5">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#ebd074]">
                Cálculo Contra Reembolso (-50% Hermandad)
              </span>
              <button
                v-if="!customItemMode"
                type="button"
                class="text-[11px] font-semibold text-[#9da7c0] underline hover:text-[#ebd074]"
                @click="manualPriceOverride = !manualPriceOverride"
              >
                {{ manualPriceOverride ? 'Usar precio Subasta automático' : 'Ajustar precio Subasta' }}
              </button>
            </div>

            <div
              v-if="customItemMode || manualPriceOverride"
              class="mt-2.5 grid grid-cols-3 gap-2"
            >
              <div>
                <label for="price-g" class="block text-[10px] text-[#9da7c0]">Oro (c/u AH)</label>
                <input
                  id="price-g"
                  v-model.number="requestForm.gold"
                  type="number"
                  min="0"
                  max="9999"
                  class="grimorio-input py-1.5 text-xs"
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
                  class="grimorio-input py-1.5 text-xs"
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
                  class="grimorio-input py-1.5 text-xs"
                />
              </div>
            </div>

            <div class="mt-3 space-y-1.5 border-t border-white/10 pt-2.5 text-xs">
              <div class="flex items-center justify-between text-[#9da7c0]">
                <span>Referencia Subasta ({{ requestForm.quantity_total || 1 }} u.):</span>
                <WowMoney :copper="requestPricing.totalAhCopper" class="line-through opacity-80" />
              </div>
              <div class="flex items-center justify-between text-sm font-bold text-[#ebd074]">
                <span>Total C.O.D. Hermandad (-50%):</span>
                <WowMoney :copper="requestPricing.totalCodCopper" />
              </div>
              <p class="text-[11px] text-emerald-300">
                Tarifa unitaria: <WowMoney :copper="requestPricing.unitCodCopper" size="xs" /> por unidad ·
                Ahorrás <WowMoney :copper="requestPricing.savedCopper" size="xs" /> frente a la Subasta.
              </p>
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
              {{ submittingRequest ? 'Publicando…' : 'Clavar en el Tablón (24 hs)' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ======================================================
         MODAL 2: TOMAR / ENTREGAR PETICIÓN (TOTAL O PARCIAL)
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
          <div>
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
            <div class="flex items-center justify-between text-[#c9d1e4]">
              <span>Adjuntar:</span>
              <strong class="text-[#f3ede0]">{{ fulfillForm.quantity || 1 }} × {{ fulfillTarget.item_name }}</strong>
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
              :disabled="submittingFulfill"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
            >
              {{
                submittingFulfill
                  ? 'Registrando…'
                  : fulfillForm.quantity >= fulfillRemaining
                    ? 'Confirmar y Sellar ENTREGADO'
                    : `Confirmar entrega (${fulfillForm.quantity} u.)`
              }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- ======================================================
         MODAL 3: NUEVO EVENTO OFICIAL (SOLO LÍDER / OFICIALES)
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
              Visible en el Tablón de Inicio durante 24 hs.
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
                Fecha y hora
              </label>
              <input
                id="ev-date"
                v-model="eventForm.event_date_label"
                type="text"
                maxlength="60"
                placeholder="Ej: Hoy 22:00 hs (ARG)"
                class="grimorio-input"
              />
            </div>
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
              placeholder="Nivel sugerido, roles que faltan, consumibles o trama de rol…"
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
              {{ submittingEvent ? 'Publicando…' : 'Publicar Evento (24 hs)' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
