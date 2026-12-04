<script setup>
import { ref, computed, onMounted } from 'vue'
import { ExternalLink, Plus, Trash2, Puzzle, Search, Clock, Check, X } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { ADDON_CATEGORIES } from '@/lib/skins'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const addons = ref([])
const pendingAddons = ref([])
const loading = ref(true)
const error = ref('')
const notice = ref('')
const priorityFilter = ref('all')
const categoryFilter = ref('all')
const searchQuery = ref('')

const failedIcons = ref({})
const reviewDrafts = ref({})
const reviewingId = ref('')

// Formulario (Admin publica directo; Miembro habilitado envía a Pendientes)
const showForm = ref(false)
const saving = ref(false)
const form = ref({
  name: '',
  category: 'Mapas y Navegación',
  priority: 'recomendado',
  description: '',
  curseforge_url: '',
  icon_url: '',
})

const availableCategories = computed(() => {
  const unique = [...new Set(addons.value.map((a) => a.category).filter(Boolean))]
  return unique.sort()
})

const priorityCounts = computed(() => ({
  all: addons.value.length,
  esencial: addons.value.filter((a) => a.priority === 'esencial').length,
  recomendado: addons.value.filter((a) => a.priority === 'recomendado').length,
  opcional: addons.value.filter((a) => a.priority === 'opcional').length,
  pending: pendingAddons.value.length,
}))

const filterTabs = computed(() => {
  const base = [
    { id: 'all', label: `Todos (${priorityCounts.value.all})` },
    { id: 'esencial', label: `Esenciales (${priorityCounts.value.esencial})` },
    { id: 'recomendado', label: `Recomendados (${priorityCounts.value.recomendado})` },
    { id: 'opcional', label: `Opcionales (${priorityCounts.value.opcional})` },
  ]
  if (auth.isMember) {
    base.push({ id: 'pending', label: `Pendientes (${priorityCounts.value.pending})` })
  }
  return base
})

const filteredAddons = computed(() => {
  const q = searchQuery.value.trim().toLowerCase()
  return addons.value.filter((a) => {
    if (priorityFilter.value !== 'all' && a.priority !== priorityFilter.value) return false
    if (categoryFilter.value !== 'all' && a.category !== categoryFilter.value) return false
    if (
      q &&
      !a.name.toLowerCase().includes(q) &&
      !a.description.toLowerCase().includes(q) &&
      !a.category.toLowerCase().includes(q)
    ) {
      return false
    }
    return true
  })
})

function syncReviewDrafts(items) {
  const next = {}
  for (const item of items) {
    next[item.id] = {
      category: reviewDrafts.value[item.id]?.category || item.category || 'Mapas y Navegación',
      priority: reviewDrafts.value[item.id]?.priority || item.priority || 'recomendado',
    }
  }
  reviewDrafts.value = next
}

function priorityStyle(priority) {
  if (priority === 'esencial') return 'badge-spark'
  if (priority === 'recomendado') return 'border border-[#d4af37]/45 bg-[#d4af37]/15 text-[#ebd074]'
  return 'border border-white/15 bg-white/5 text-[#b7c0d8]'
}

function priorityLabel(priority) {
  if (priority === 'esencial') return 'Esencial'
  if (priority === 'recomendado') return 'Recomendado'
  return 'Opcional'
}

async function loadAddons(force = false) {
  loading.value = true
  try {
    const data = await apiFetch('/api/addons', { force })
    addons.value = data.addons || []
    pendingAddons.value = data.pendingAddons || []
    syncReviewDrafts(pendingAddons.value)
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function createAddon() {
  saving.value = true
  error.value = ''
  notice.value = ''
  try {
    const res = await apiFetch('/api/addons', {
      method: 'POST',
      body: form.value,
    })
    form.value = {
      name: '',
      category: 'Mapas y Navegación',
      priority: 'recomendado',
      description: '',
      curseforge_url: '',
      icon_url: '',
    }
    showForm.value = false
    if (res.pending) {
      notice.value =
        '¡Sugerencia enviada! Tu addon quedó en la sección Pendientes hasta que un Oficial lo revise y lo apruebe.'
      priorityFilter.value = 'pending'
    } else {
      notice.value = 'Addon agregado y publicado en el pack oficial.'
    }
    await loadAddons(true)
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

async function approvePendingAddon(addon) {
  const draft = reviewDrafts.value[addon.id] || {
    category: addon.category,
    priority: addon.priority,
  }
  reviewingId.value = addon.id
  error.value = ''
  notice.value = ''
  try {
    await apiFetch(`/api/addons/${encodeURIComponent(addon.id)}`, {
      method: 'PATCH',
      body: {
        status: 'approved',
        category: draft.category,
        priority: draft.priority,
      },
    })
    notice.value = `"${addon.name}" fue aprobado y publicado en ${draft.category} (${priorityLabel(draft.priority)}).`
    await loadAddons(true)
  } catch (err) {
    error.value = err.message
  } finally {
    reviewingId.value = ''
  }
}

async function deleteAddon(addon, isPending = false) {
  const msg = isPending
    ? auth.isAdmin
      ? `¿Rechazar y eliminar la sugerencia "${addon.name}"?`
      : `¿Retirar tu sugerencia pendiente "${addon.name}"?`
    : `¿Quitar "${addon.name}" de la lista de Addons recomendados?`
  if (!window.confirm(msg)) return

  error.value = ''
  notice.value = ''
  try {
    await apiFetch(`/api/addons/${encodeURIComponent(addon.id)}`, { method: 'DELETE' })
    if (isPending) {
      notice.value = auth.isAdmin
        ? `Sugerencia "${addon.name}" rechazada.`
        : `Sugerencia "${addon.name}" retirada.`
    }
    await loadAddons(true)
  } catch (err) {
    error.value = err.message
  }
}

onMounted(() => loadAddons())
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-6">
      <div>
        <span class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
          Pack WoW Forever · CurseForge
        </span>
        <h1 class="mt-1.5 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Addons Recomendados
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Selección oficial de Starbomb Guild para WoW Forever, organizada por prioridad y categoría con enlaces directos a CurseForge.
        </p>
      </div>

      <button
        v-if="auth.isMember"
        type="button"
        class="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs"
        @click="showForm = !showForm"
      >
        <Plus class="h-4 w-4" />
        {{ showForm ? 'Cerrar panel' : auth.isAdmin ? 'Agregar Addon' : 'Sugerir Addon' }}
      </button>
    </div>

    <!-- Aviso para Admins si hay addons pendientes de revisión -->
    <div
      v-if="auth.isAdmin && pendingAddons.length > 0 && priorityFilter !== 'pending'"
      class="mt-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-xs text-amber-200"
    >
      <div class="flex items-center gap-2">
        <Clock class="h-4 w-4 shrink-0 text-amber-300" />
        <span>
          Tenés <strong class="font-bold text-amber-100">{{ pendingAddons.length }}</strong>
          addon{{ pendingAddons.length > 1 ? 's' : '' }} sugerido{{ pendingAddons.length > 1 ? 's' : '' }}
          por miembros esperando revisión.
        </span>
      </div>
      <button
        type="button"
        class="rounded-lg border border-amber-300/50 bg-amber-400/20 px-3 py-1 font-semibold text-amber-100 transition hover:bg-amber-400/30"
        @click="priorityFilter = 'pending'"
      >
        Revisar pendientes
      </button>
    </div>

    <div
      v-if="notice"
      class="mt-5 flex items-center justify-between gap-3 rounded-xl border border-emerald-400/35 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200"
    >
      <span>{{ notice }}</span>
      <button type="button" class="text-emerald-300 hover:text-white" aria-label="Cerrar aviso" @click="notice = ''">
        <X class="h-4 w-4" />
      </button>
    </div>

    <p
      v-if="error"
      role="alert"
      class="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
    >
      {{ error }}
    </p>

    <!-- Formulario Admin / Miembro -->
    <div v-if="auth.isMember && showForm" class="grimorio-panel mt-6 rounded-2xl p-6">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <h2 class="font-display text-lg font-bold text-[#ebd074]">
          {{ auth.isAdmin ? 'Nuevo Addon Recomendado' : 'Sugerir un Addon para la Guild' }}
        </h2>
        <span
          v-if="!auth.isAdmin"
          class="inline-flex items-center gap-1.5 rounded-full border border-amber-400/40 bg-amber-400/15 px-3 py-1 text-[11px] font-semibold text-amber-200"
        >
          <Clock class="h-3.5 w-3.5" />
          Queda en Pendientes hasta revisión de un Oficial
        </span>
      </div>

      <form class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="createAddon">
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Nombre del Addon *</label>
          <input v-model="form.name" type="text" required class="grimorio-input" placeholder="Ej: AtlasLoot Forever" />
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Link a CurseForge *</label>
          <input
            v-model="form.curseforge_url"
            type="url"
            required
            class="grimorio-input"
            placeholder="https://www.curseforge.com/wow/addons/..."
          />
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Categoría sugerida</label>
          <select v-model="form.category" class="grimorio-input">
            <option v-for="cat in ADDON_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
          </select>
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Prioridad sugerida</label>
          <select v-model="form.priority" class="grimorio-input">
            <option value="esencial">Esencial</option>
            <option value="recomendado">Recomendado</option>
            <option value="opcional">Opcional</option>
          </select>
        </div>
        <div class="sm:col-span-2">
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">URL de ícono (opcional)</label>
          <input
            v-model="form.icon_url"
            type="url"
            class="grimorio-input"
            placeholder="Dejalo vacío para tomar el ícono oficial automáticamente desde CurseForge"
          />
        </div>
        <div class="sm:col-span-2">
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Descripción breve *</label>
          <textarea
            v-model="form.description"
            rows="2"
            required
            class="grimorio-input"
            placeholder="Explicá en 1 o 2 líneas para qué sirve dentro de la guild…"
          />
        </div>
        <div class="flex justify-end gap-2 sm:col-span-2">
          <button
            type="button"
            class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
            @click="showForm = false"
          >
            Cancelar
          </button>
          <button type="submit" :disabled="saving" class="btn-gold rounded-xl px-5 py-2 text-xs">
            {{
              saving
                ? 'Enviando…'
                : auth.isAdmin
                  ? 'Guardar Addon'
                  : 'Enviar a Pendientes'
            }}
          </button>
        </div>
      </form>
    </div>

    <!-- Filtros: Prioridad / Pendientes + Categoría + Búsqueda -->
    <div class="mt-6 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
      <div class="flex flex-wrap gap-2">
        <button
          v-for="tab in filterTabs"
          :key="tab.id"
          type="button"
          class="rounded-full px-4 py-1.5 text-xs font-semibold transition"
          :class="
            priorityFilter === tab.id
              ? tab.id === 'pending'
                ? 'bg-amber-400 text-[#110d04]'
                : 'bg-[#d4af37] text-[#110d04]'
              : tab.id === 'pending' && priorityCounts.pending > 0
                ? 'border border-amber-400/50 bg-amber-400/15 text-amber-200 hover:border-amber-300'
                : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
          "
          @click="priorityFilter = tab.id"
        >
          {{ tab.label }}
        </button>
      </div>

      <div v-if="priorityFilter !== 'pending'" class="grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:w-[460px]">
        <select v-model="categoryFilter" aria-label="Filtrar por categoría" class="grimorio-input py-2 text-xs">
          <option value="all">Todas las categorías</option>
          <option v-for="cat in availableCategories" :key="cat" :value="cat">
            {{ cat }}
          </option>
        </select>

        <div class="relative">
          <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8aa8]" />
          <input
            v-model="searchQuery"
            type="search"
            placeholder="Buscar addon…"
            class="grimorio-input py-2 pl-9 text-xs"
          />
        </div>
      </div>
    </div>

    <!-- =====================================================
         SECCIÓN PENDIENTES DE REVISIÓN (MIEMBROS & ADMINS)
         ===================================================== -->
    <template v-if="priorityFilter === 'pending' && auth.isMember">
      <div v-if="loading" class="py-16 text-center text-sm text-[#9da7c0]">
        Cargando addons pendientes…
      </div>

      <div
        v-else-if="pendingAddons.length === 0"
        class="grimorio-panel mt-8 rounded-2xl p-10 text-center text-sm text-[#9da7c0]"
      >
        {{
          auth.isAdmin
            ? 'No hay addons pendientes de revisión en este momento.'
            : 'No tenés sugerencias pendientes. Podés usar "Sugerir Addon" para proponer uno nuevo.'
        }}
      </div>

      <div v-else class="mt-8 space-y-4">
        <p class="text-xs text-[#9da7c0]">
          {{
            auth.isAdmin
              ? 'Revisá cada sugerencia, ajustá su categoría o prioridad si hace falta, y aprobala para que aparezca en el pack oficial.'
              : 'Estas son tus sugerencias en cola. Cuando un Oficial las apruebe pasarán a la lista oficial de la hermandad.'
          }}
        </p>

        <div class="grid grid-cols-1 gap-5 md:grid-cols-2">
          <article
            v-for="addon in pendingAddons"
            :key="addon.id"
            class="grimorio-panel flex flex-col justify-between rounded-2xl border-amber-400/35 p-6"
          >
            <div class="space-y-3">
              <div class="flex items-start justify-between gap-3">
                <div class="flex items-center gap-3">
                  <img
                    v-if="addon.icon_url && !failedIcons[addon.id]"
                    :src="addon.icon_url"
                    :alt="`Ícono de ${addon.name}`"
                    width="44"
                    height="44"
                    loading="lazy"
                    class="h-11 w-11 shrink-0 rounded-xl border border-amber-400/40 bg-[#0b1020] object-cover shadow-md"
                    @error="failedIcons[addon.id] = true"
                  />
                  <span
                    v-else
                    class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-amber-400/35 bg-[#1b2540] text-amber-300"
                  >
                    <Puzzle class="h-5 w-5" />
                  </span>
                  <div>
                    <h2 class="font-display text-base font-bold leading-snug text-[#f3ede0] sm:text-lg">
                      {{ addon.name }}
                    </h2>
                    <p class="text-[11px] text-[#9da7c0]">
                      Sugerido por <strong class="text-[#ebd074]">{{ addon.submitted_by_name || 'Miembro' }}</strong>
                    </p>
                  </div>
                </div>

                <span class="inline-flex shrink-0 items-center gap-1 rounded-full border border-amber-400/45 bg-amber-400/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-200">
                  <Clock class="h-3 w-3" />
                  Pendiente
                </span>
              </div>

              <p class="text-sm leading-relaxed text-[#b9c2d8]">
                {{ addon.description }}
              </p>

              <!-- Recategorización en línea (solo Admin) -->
              <div
                v-if="auth.isAdmin && reviewDrafts[addon.id]"
                class="grid grid-cols-1 gap-3 rounded-xl border border-white/10 bg-[#0b1020]/70 p-3.5 sm:grid-cols-2"
              >
                <div>
                  <label :for="`cat-${addon.id}`" class="mb-1 block text-[11px] font-semibold text-[#9da7c0]">
                    Categoría final
                  </label>
                  <select
                    :id="`cat-${addon.id}`"
                    v-model="reviewDrafts[addon.id].category"
                    class="grimorio-input py-1.5 text-xs"
                  >
                    <option v-for="cat in ADDON_CATEGORIES" :key="cat" :value="cat">{{ cat }}</option>
                  </select>
                </div>
                <div>
                  <label :for="`prio-${addon.id}`" class="mb-1 block text-[11px] font-semibold text-[#9da7c0]">
                    Prioridad final
                  </label>
                  <select
                    :id="`prio-${addon.id}`"
                    v-model="reviewDrafts[addon.id].priority"
                    class="grimorio-input py-1.5 text-xs"
                  >
                    <option value="esencial">Esencial</option>
                    <option value="recomendado">Recomendado</option>
                    <option value="opcional">Opcional</option>
                  </select>
                </div>
              </div>

              <!-- Vista informativa para el Miembro que lo sugirió -->
              <div v-else class="flex flex-wrap items-center gap-2 text-xs text-[#9da7c0]">
                <span class="rounded-lg border border-white/10 bg-white/5 px-2.5 py-1">
                  {{ addon.category }}
                </span>
                <span class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold" :class="priorityStyle(addon.priority)">
                  {{ priorityLabel(addon.priority) }}
                </span>
              </div>
            </div>

            <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-4">
              <a
                :href="addon.curseforge_url"
                target="_blank"
                rel="noopener noreferrer"
                class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Revisar en CurseForge
                <ExternalLink class="h-3.5 w-3.5" />
              </a>

              <div class="flex items-center gap-2">
                <button
                  v-if="auth.isAdmin"
                  type="button"
                  :disabled="reviewingId === addon.id"
                  class="btn-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs disabled:opacity-60"
                  @click="approvePendingAddon(addon)"
                >
                  <Check class="h-3.5 w-3.5" />
                  {{ reviewingId === addon.id ? 'Aprobando…' : 'Aprobar y añadir' }}
                </button>

                <button
                  type="button"
                  class="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 px-3 py-2 text-xs font-medium text-rose-300 transition hover:bg-rose-500/15"
                  @click="deleteAddon(addon, true)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                  {{ auth.isAdmin ? 'Rechazar' : 'Retirar' }}
                </button>
              </div>
            </div>
          </article>
        </div>
      </div>
    </template>

    <!-- =====================================================
         CATÁLOGO OFICIAL APROBADO
         ===================================================== -->
    <template v-else>
      <div v-if="loading" class="flex min-h-[760px] items-center justify-center text-sm text-[#9da7c0]">
        Cargando addons recomendados…
      </div>

      <div
        v-else-if="filteredAddons.length === 0"
        class="grimorio-panel mt-8 rounded-2xl p-10 text-center text-sm text-[#9da7c0]"
      >
        No se encontraron addons con los filtros seleccionados.
      </div>

      <div v-else class="mt-8 grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
        <article
          v-for="addon in filteredAddons"
          :key="addon.id"
          class="grimorio-panel card-hover flex flex-col justify-between rounded-2xl p-6"
        >
          <div class="space-y-3">
            <div class="flex items-start justify-between gap-3">
              <div class="flex items-center gap-3">
                <img
                  v-if="addon.icon_url && !failedIcons[addon.id]"
                  :src="addon.icon_url"
                  :alt="`Ícono de ${addon.name}`"
                  width="44"
                  height="44"
                  loading="lazy"
                  class="h-11 w-11 shrink-0 rounded-xl border border-[#d4af37]/40 bg-[#0b1020] object-cover shadow-md"
                  @error="failedIcons[addon.id] = true"
                />
                <span
                  v-else
                  class="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl border border-[#d4af37]/35 bg-[#1b2540] text-[#ebd074]"
                >
                  <Puzzle class="h-5 w-5" />
                </span>
                <div>
                  <h2 class="font-display text-base font-bold leading-snug text-[#f3ede0] sm:text-lg">
                    {{ addon.name }}
                  </h2>
                  <span class="text-[11px] text-[#8d98b5]">{{ addon.category }}</span>
                </div>
              </div>

              <span
                class="shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                :class="priorityStyle(addon.priority)"
              >
                {{ priorityLabel(addon.priority) }}
              </span>
            </div>

            <p class="text-sm leading-relaxed text-[#b9c2d8]">
              {{ addon.description }}
            </p>
          </div>

          <div class="mt-6 flex items-center justify-between gap-2 border-t border-white/10 pt-4">
            <a
              :href="addon.curseforge_url"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Ver en CurseForge
              <ExternalLink class="h-3.5 w-3.5" />
            </a>

            <button
              v-if="auth.isAdmin"
              type="button"
              class="rounded-lg border border-rose-500/40 p-2 text-rose-400 transition hover:bg-rose-500/15"
              :aria-label="`Quitar ${addon.name}`"
              @click="deleteAddon(addon, false)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
          </div>
        </article>
      </div>
    </template>

    <!-- Guía rápida para nuevos miembros -->
    <div class="grimorio-panel-soft mt-12 rounded-2xl p-6">
      <h2 class="font-display text-base font-bold text-[#ebd074]">
        ¿Primera vez instalando el pack de WoW Forever?
      </h2>
      <ol class="mt-3 grid grid-cols-1 gap-4 text-xs leading-relaxed text-[#b7c0d8] sm:grid-cols-3">
        <li>
          <strong class="text-[#f3ede0]">1. Abrí CurseForge App</strong> (seleccionando la versión <span class="text-[#ebd074]">WoW Forever</span>) o descargá directo desde cada tarjeta.
        </li>
        <li>
          <strong class="text-[#f3ede0]">2. Instalá primero los Esenciales</strong> (<span class="text-[#ebd074]">AtlasLoot, OpenMap, WorldMap Forever, Leatrix Plus y ambos DBM</span>).
        </li>
        <li>
          <strong class="text-[#f3ede0]">3. Sumá los Recomendados y Opcionales</strong> según tus profesiones, economía en subasta o estilo de interfaz.
        </li>
      </ol>
    </div>
  </section>
</template>
