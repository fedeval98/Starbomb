<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Search,
  Users,
  BookOpen,
  Link2,
  RefreshCw,
  Swords,
  Table2,
  LayoutGrid,
  ArrowUpDown,
  Trophy,
  X,
} from 'lucide-vue-next'
import CharacterMiniCard from '@/components/CharacterMiniCard.vue'
import WowRoleBadge from '@/components/WowRoleBadge.vue'
import { apiFetch } from '@/lib/api'
import { formatRelativeDate } from '@/lib/skins'
import {
  characterSheetPath,
  getProfessionIconUrl,
  wowClassColorClass,
  wowQualityPillClass,
  wowheadItemUrl,
} from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const members = ref([])
const unlinkedTracked = ref([])
const lastSync = ref(null)
const blizzardConfigured = ref(false)
const loading = ref(true)
const syncing = ref(false)
const busyKey = ref('')
const notice = ref('')
const error = ref('')

const viewMode = ref('table') // 'table' | 'cards'
const sortBy = ref('name') // 'name' | 'level' | 'gear' | 'prof'
const sortDir = ref('asc')
const searchQuery = ref('')
const professionFilter = ref('all')
const roleFilter = ref('all') // 'all' | 'admin' | 'member'
const adminAssignTarget = ref({})

const availableProfessions = computed(() => {
  const map = new Map()
  for (const m of members.value) {
    for (const pr of m.professions || []) {
      if (!map.has(pr.id)) map.set(pr.id, pr.name)
    }
  }
  for (const t of unlinkedTracked.value) {
    for (const pr of t.professions || []) {
      if (!map.has(pr.id)) map.set(pr.id, pr.name)
    }
  }
  return Array.from(map.entries())
    .map(([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name, 'es'))
})

function guildRankLabel(rank) {
  if (rank === 0) return 'Maestro'
  if (rank === 1) return 'Oficial'
  if (rank === 2) return 'Veterano'
  return ''
}

function gearScore(eq) {
  if (!eq) return 0
  return (
    (eq.legendary || 0) * 1000 +
    (eq.epic || 0) * 200 +
    (eq.rare || 0) * 40 +
    (eq.uncommon || 0) * 5 +
    (eq.total || 0)
  )
}

function maxProfSkill(profs) {
  return (profs || []).reduce((m, p) => Math.max(m, Number(p.skill || 0)), 0)
}

const unifiedRows = computed(() => {
  const rows = []
  const q = searchQuery.value.trim().toLowerCase()
  const myId = auth.user?.id || ''

  for (const m of members.value) {
    if (roleFilter.value !== 'all' && m.role !== roleFilter.value) continue
    const isOwnAccount = Boolean(myId && m.id === myId)
    for (const c of m.characters || []) {
      rows.push({
        key: c.key,
        name: c.name,
        name_key: c.name_key,
        avatar_url: c.avatar_url || '',
        race: c.race || '',
        class_name: c.class_name || '',
        role: c.role || '',
        spec_name: c.spec_name || '',
        points_split: c.points_split || '',
        level: Number(c.level || 0),
        guild_rank: Number.isFinite(Number(c.guild_rank)) ? Number(c.guild_rank) : 99,
        professions: c.professions || [],
        equipment: c.equipment || {},
        equipment_summary: c.equipment_summary || { total: 0, notable: [] },
        stats: c.stats || null,
        book: c.book || null,
        ownerName: m.display_name,
        ownerRole: m.role,
        ownerId: m.id,
        achievementPoints: Number(m.achievement_points || 0),
        achievementCount: Number(m.achievement_count || 0),
        isOwn: isOwnAccount,
        claimed: true,
        canUnlink: Boolean(c.claimed),
        rawTracked: null,
      })
    }
  }

  if (roleFilter.value === 'all') {
    for (const t of unlinkedTracked.value) {
      rows.push({
        key: `unlinked:${t.name_key}`,
        name: t.display_name,
        name_key: t.name_key,
        avatar_url: t.avatar_url || '',
        race: t.race || '',
        class_name: t.class_name || '',
        role: t.role || '',
        spec_name: t.spec_name || '',
        points_split: t.points_split || '',
        level: Number(t.level || 0),
        guild_rank: Number.isFinite(Number(t.guild_rank)) ? Number(t.guild_rank) : 99,
        professions: t.professions || [],
        equipment: t.equipment || {},
        equipment_summary: t.equipment_summary || { total: 0, notable: [] },
        stats: t.stats || null,
        book: null,
        ownerName: '',
        ownerRole: '',
        ownerId: '',
        achievementPoints: 0,
        achievementCount: 0,
        isOwn: false,
        claimed: false,
        canUnlink: false,
        rawTracked: t,
      })
    }
  }

  const filtered = rows.filter((r) => {
    if (
      professionFilter.value !== 'all' &&
      !(r.professions || []).some((pr) => pr.id === professionFilter.value)
    ) {
      return false
    }
    if (q) {
      const hay = [
        r.name,
        r.ownerName,
        r.race,
        r.class_name,
        r.spec_name,
        r.role === 'tank' ? 'tanque tank' : r.role === 'healer' ? 'sanador healer' : 'dps',
        ...(r.professions || []).map((p) => p.name),
        ...(r.equipment_summary?.notable || []).map((it) => it.name),
      ]
        .join(' ')
        .toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  const dir = sortDir.value === 'asc' ? 1 : -1
  filtered.sort((a, b) => {
    // Los personajes de la cuenta logueada siempre aparecen primero
    if (a.isOwn !== b.isOwn) return a.isOwn ? -1 : 1
    if (sortBy.value === 'name') return a.name.localeCompare(b.name, 'es') * dir
    if (sortBy.value === 'gear') {
      return (
        (gearScore(a.equipment_summary) - gearScore(b.equipment_summary)) * dir ||
        a.name.localeCompare(b.name, 'es')
      )
    }
    if (sortBy.value === 'prof') {
      return (
        (maxProfSkill(a.professions) - maxProfSkill(b.professions)) * dir ||
        a.name.localeCompare(b.name, 'es')
      )
    }
    return (a.level - b.level) * dir || a.name.localeCompare(b.name, 'es')
  })

  return filtered
})

function toggleSort(column) {
  if (sortBy.value === column) {
    sortDir.value = sortDir.value === 'desc' ? 'asc' : 'desc'
  } else {
    sortBy.value = column
    sortDir.value = column === 'name' ? 'asc' : 'desc'
  }
}

function setViewMode(nextMode) {
  viewMode.value = nextMode
  router.replace({ query: { ...route.query, vista: nextMode === 'cards' ? 'tarjetas' : 'tabla' } }).catch(() => {})
}

watch(
  () => route.query.vista,
  (v) => {
    if (v === 'tarjetas') viewMode.value = 'cards'
    else if (v === 'tabla') viewMode.value = 'table'
  },
  { immediate: true },
)

async function loadMembers(force = false) {
  loading.value = true
  error.value = ''
  try {
    const data = await apiFetch('/api/members', { force })
    members.value = data.members || []
    unlinkedTracked.value = data.unlinkedTracked || []
    lastSync.value = data.lastSync || null
    blizzardConfigured.value = Boolean(data.blizzardConfigured)
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function claimTrackedCharacter(tracked, explicitUserId = '') {
  busyKey.value = tracked.name_key
  error.value = ''
  notice.value = ''
  try {
    await apiFetch(`/api/profiles/${encodeURIComponent(tracked.name_key)}/claim`, {
      method: 'POST',
      body: explicitUserId ? { user_id: explicitUserId } : {},
    })
    notice.value = `"${tracked.display_name}" quedó vinculado al perfil del miembro y se actualizará automáticamente con el Tracker.`
    await loadMembers(true)
  } catch (err) {
    error.value = err.message
  } finally {
    busyKey.value = ''
  }
}

async function unlinkTrackedCharacter(charObj) {
  if (!window.confirm(`¿Desvincular "${charObj.name}" de este perfil?`)) return
  busyKey.value = charObj.name_key
  error.value = ''
  notice.value = ''
  try {
    await apiFetch(`/api/profiles/${encodeURIComponent(charObj.name_key)}/claim`, {
      method: 'DELETE',
    })
    notice.value = `"${charObj.name}" fue desvinculado.`
    await loadMembers(true)
  } catch (err) {
    error.value = err.message
  } finally {
    busyKey.value = ''
  }
}

async function syncGuildBlizzardNow() {
  syncing.value = true
  error.value = ''
  notice.value = ''
  try {
    const res = await apiFetch('/api/members/sync', { method: 'POST' })
    if (res.synced) {
      notice.value = `Roster de ${res.guildName} sincronizado desde Blizzard API: ${res.membersCount} personajes, ${res.professionsFetched} profesiones y ${res.avatarsFetched} retratos 3D.`
      await loadMembers(true)
    } else {
      notice.value = res.message || 'Blizzard API todavía no está configurada.'
    }
  } catch (err) {
    error.value = err.message
  } finally {
    syncing.value = false
  }
}

onMounted(() => loadMembers())
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <!-- Header -->
    <div class="flex flex-col gap-4 border-b border-[var(--border-gold)] pb-6 lg:flex-row lg:items-end lg:justify-between">
      <div class="min-w-0 flex-1">
        <span class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
          Hermandad Alianza · WoW Forever EU-RP
        </span>
        <h1 class="mt-1.5 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Miembros de Starbomb
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Cada miembro agrupa sus personajes, grimorios y el
          <strong class="text-[#f3ede0]">progreso automático de nivel, profesiones y retrato 3D</strong>
          sincronizado directamente desde la <span class="text-[#ebd074]">API de Blizzard (WoW Forever EU-RP)</span>.
        </p>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2.5 lg:justify-end">
        <span
          class="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#12192d] px-3.5 py-1.5 text-xs text-[#9da7c0]"
        >
          <span
            class="h-2 w-2 rounded-full"
            :class="blizzardConfigured ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]' : 'bg-[#d4af37]'"
          />
          Blizzard API · {{ lastSync ? formatRelativeDate(lastSync) : 'En línea' }}
        </span>

        <RouterLink
          :to="auth.isMember && auth.user?.id ? `/logros?miembro=${encodeURIComponent(auth.user.id)}` : '/logros'"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold"
        >
          <Trophy class="h-3.5 w-3.5" aria-hidden="true" />
          {{ auth.isMember ? 'Mis Logros' : 'Salón de Logros' }}
        </RouterLink>

        <button
          v-if="auth.isAdmin"
          type="button"
          :disabled="syncing"
          class="btn-gold inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs disabled:opacity-60"
          @click="syncGuildBlizzardNow"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': syncing }" aria-hidden="true" />
          {{ syncing ? 'Sincronizando…' : 'Sincronizar Hermandad' }}
        </button>

        <RouterLink
          v-else-if="auth.isMember"
          to="/mi-cuenta?tab=alter"
          class="btn-outline-gold inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs font-semibold"
        >
          <Users class="h-3.5 w-3.5" aria-hidden="true" />
          Gestionar mis PJs
        </RouterLink>
      </div>
    </div>

    <div
      v-if="notice"
      role="status"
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

    <!-- Filtros + Selector de Vista (Tabla Unificada / Tarjetas) -->
    <div class="grimorio-panel mt-6 rounded-2xl p-4 sm:p-5">
      <div class="grid grid-cols-1 gap-3 md:grid-cols-12 md:items-center">
        <div class="relative md:col-span-4">
          <Search class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7f8aa8]" />
          <input
            v-model="searchQuery"
            type="search"
            name="query"
            aria-label="Buscar personaje, miembro, clase, ítem o profesión"
            placeholder="Buscar personaje, miembro, clase, ítem o profesión…"
            class="grimorio-input pl-10"
          />
        </div>

        <div class="md:col-span-3">
          <select
            v-model="professionFilter"
            aria-label="Filtrar miembros por profesión"
            class="grimorio-input"
          >
            <option value="all">Todas las profesiones</option>
            <option v-for="prof in availableProfessions" :key="prof.id" :value="prof.id">
              {{ prof.name }}
            </option>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 md:col-span-3">
          <button
            v-for="tab in [
              { id: 'all', label: 'Todos' },
              { id: 'admin', label: 'Oficiales' },
              { id: 'member', label: 'Miembros' },
            ]"
            :key="tab.id"
            type="button"
            class="rounded-full px-3 py-1.5 text-xs font-semibold transition"
            :class="
              roleFilter === tab.id
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0b1020] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="roleFilter = tab.id"
          >
            {{ tab.label }}
          </button>
        </div>

        <div class="flex items-center gap-1 md:col-span-2 md:justify-end" role="group" aria-label="Modo de vista">
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
            :class="
              viewMode === 'table'
                ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                : 'border-white/10 bg-[#0b1020] text-[#9da7c0] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
            "
            @click="setViewMode('table')"
          >
            <Table2 class="h-3.5 w-3.5" aria-hidden="true" />
            Tabla
          </button>
          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition"
            :class="
              viewMode === 'cards'
                ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                : 'border-white/10 bg-[#0b1020] text-[#9da7c0] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
            "
            @click="setViewMode('cards')"
          >
            <LayoutGrid class="h-3.5 w-3.5" aria-hidden="true" />
            Tarjetas
          </button>
        </div>
      </div>
    </div>

    <!-- Lista de Miembros -->
    <div
      v-if="loading"
      class="grimorio-panel mt-8 flex min-h-[420px] items-center justify-center rounded-2xl text-sm text-[#9da7c0]"
    >
      Cargando miembros de la hermandad…
    </div>

    <div
      v-else-if="unifiedRows.length === 0"
      class="grimorio-panel mt-8 rounded-2xl p-12 text-center"
    >
      <Users class="mx-auto h-9 w-9 text-[#d4af37]/60" />
      <p class="mt-3 font-display text-lg text-[#ebd074]">No se encontraron miembros con esos filtros</p>
      <p class="mt-1 text-sm text-[#9da7c0]">Probá limpiar la búsqueda o seleccionar otra profesión.</p>
    </div>

    <!-- =====================================================
         VISTA 1: TABLA UNIFICADA DE HERMANDAD (CON EQUIPO + ARMERÍA)
         ===================================================== -->
    <section v-else-if="viewMode === 'table'" class="grimorio-panel mt-8 overflow-hidden rounded-2xl">
      <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-gold)] px-5 py-4">
        <div>
          <h2 class="font-display text-lg font-bold text-[#ebd074]">
            Tabla Unificada de Personajes ({{ unifiedRows.length }})
          </h2>
          <p class="text-xs text-[#9da7c0]">
            Hacé clic en cualquier personaje o en «Ver ficha» para abrir su Armería completa con equipo en vivo, estadísticas, profesiones y crónicas.
          </p>
        </div>
      </div>

      <div class="overflow-x-auto">
        <table class="w-full min-w-[820px] border-collapse text-left text-xs">
          <thead>
            <tr class="border-b border-white/10 bg-[#0b1020]/75 text-xs font-semibold uppercase tracking-[0.12em] text-[#8f9bb8]">
              <th class="px-4 py-3">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 transition hover:text-[#ebd074]"
                  @click="toggleSort('name')"
                >
                  Personaje
                  <ArrowUpDown class="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th class="px-3 py-3">Clase y Raza</th>
              <th class="px-3 py-3">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 transition hover:text-[#ebd074]"
                  @click="toggleSort('level')"
                >
                  Nivel
                  <ArrowUpDown class="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th class="px-3 py-3">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 transition hover:text-[#ebd074]"
                  @click="toggleSort('prof')"
                >
                  Profesiones
                  <ArrowUpDown class="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th class="px-3 py-3">
                <button
                  type="button"
                  class="inline-flex items-center gap-1 transition hover:text-[#ebd074]"
                  @click="toggleSort('gear')"
                >
                  Equipo destacado
                  <ArrowUpDown class="h-3 w-3" aria-hidden="true" />
                </button>
              </th>
              <th class="px-4 py-3 text-right">Ficha y Acciones</th>
            </tr>
          </thead>

          <tbody class="divide-y divide-white/8">
            <tr
              v-for="row in unifiedRows"
              :key="row.key"
              class="transition"
              :class="row.isOwn ? 'bg-[#d4af37]/[0.07] hover:bg-[#d4af37]/[0.11]' : 'hover:bg-white/[0.025]'"
            >
              <!-- Personaje -->
              <td class="px-4 py-3.5">
                <div class="flex items-center gap-3">
                  <RouterLink
                    :to="characterSheetPath(row.name_key)"
                    class="shrink-0"
                    tabindex="-1"
                    aria-hidden="true"
                  >
                    <img
                      v-if="row.avatar_url"
                      :src="row.avatar_url"
                      alt=""
                      width="40"
                      height="40"
                      loading="lazy"
                      decoding="async"
                      class="h-10 w-10 rounded-lg border border-[#d4af37]/50 bg-[#0a0f1e] object-cover transition hover:border-[#ebd074]"
                    />
                    <div
                      v-else
                      class="flex h-10 w-10 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#19243d] font-display text-xs font-bold text-[#ebd074]"
                    >
                      {{ row.name.slice(0, 2).toUpperCase() }}
                    </div>
                  </RouterLink>
                  <div class="min-w-0">
                    <div class="flex flex-wrap items-center gap-1.5">
                      <RouterLink
                        :to="characterSheetPath(row.name_key)"
                        class="truncate font-display text-sm font-bold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                      >
                        {{ row.name }}
                      </RouterLink>
                      <span
                        v-if="row.isOwn"
                        class="badge-spark rounded-full px-2 py-0.5 text-xs font-semibold"
                      >
                        Tu PJ
                      </span>
                      <span
                        v-if="guildRankLabel(row.guild_rank)"
                        class="rounded-full border border-[#d4af37]/35 bg-[#d4af37]/12 px-2 py-0.5 text-xs font-semibold text-[#ebd074]"
                      >
                        {{ guildRankLabel(row.guild_rank) }}
                      </span>
                    </div>
                    <p class="mt-0.5 text-xs text-[#8d98b5]">
                      <template v-if="row.ownerName">
                        Miembro: <span class="text-[#c3cbe0]">{{ row.ownerName }}</span>
                      </template>
                      <template v-else>Roster oficial STARBOMB</template>
                    </p>
                  </div>
                </div>
              </td>

              <!-- Clase y Raza -->
              <td class="px-3 py-3.5">
                <div class="flex items-center gap-2">
                  <WowRoleBadge
                    :role="row.role"
                    :spec-name="row.spec_name"
                    :points-split="row.points_split"
                    size="sm"
                  />
                  <div>
                    <p class="font-semibold" :class="wowClassColorClass(row.class_name)">
                      {{ row.class_name || '—' }}
                      <span v-if="row.spec_name" class="font-normal text-[#b7c0d8]">· {{ row.spec_name }}</span>
                    </p>
                    <p class="text-xs text-[#8d98b5]">{{ row.race || 'Alianza' }}</p>
                  </div>
                </div>
              </td>

              <!-- Nivel -->
              <td class="px-3 py-3.5 whitespace-nowrap">
                <span
                  v-if="row.level > 0"
                  class="inline-flex whitespace-nowrap rounded-md border border-[#ebd074]/45 bg-[#d4af37]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#ebd074] tabular-nums"
                >
                  Nv. {{ row.level }}
                </span>
                <span v-else class="text-[#69748f]">—</span>
              </td>

              <!-- Profesiones -->
              <td class="px-3 py-3.5">
                <div v-if="row.professions?.length" class="flex flex-wrap gap-1.5">
                  <RouterLink
                    v-for="prof in row.professions.slice(0, 3)"
                    :key="prof.id"
                    :to="prof.guideId ? `/profesiones?p=${prof.guideId}&from=${Math.min(299, prof.skill)}` : '/profesiones'"
                    class="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0b1020]/90 px-2 py-1 text-xs text-[#d9dff0] transition hover:border-[#ebd074]/55 hover:text-[#ebd074]"
                    :title="`Ver guía de ${prof.name} desde nivel ${prof.skill}`"
                  >
                    <img
                      v-if="getProfessionIconUrl(prof.id || prof.name)"
                      :src="getProfessionIconUrl(prof.id || prof.name)"
                      alt=""
                      aria-hidden="true"
                      width="14"
                      height="14"
                      loading="lazy"
                      class="h-3.5 w-3.5 shrink-0 rounded-sm object-cover"
                    />
                    <span>{{ prof.name }}</span>
                    <strong class="font-mono text-[#ebd074] tabular-nums">{{ prof.skill }}</strong>
                  </RouterLink>
                </div>
                <span v-else class="text-[#69748f]">Sin registrar</span>
              </td>

              <!-- Equipo destacado -->
              <td class="px-3 py-3.5">
                <div v-if="row.equipment_summary?.total > 0" class="space-y-1.5">
                  <div class="flex flex-wrap items-center gap-1">
                    <span
                      v-if="row.equipment_summary.epic > 0"
                      class="rounded border border-[#c984ff]/40 bg-[#c984ff]/10 px-1.5 py-0.5 text-xs font-semibold text-[#d39bff] tabular-nums"
                    >
                      {{ row.equipment_summary.epic }} Ép
                    </span>
                    <span
                      v-if="row.equipment_summary.rare > 0"
                      class="rounded border border-[#4fb2ff]/40 bg-[#4fb2ff]/10 px-1.5 py-0.5 text-xs font-semibold text-[#66beff] tabular-nums"
                    >
                      {{ row.equipment_summary.rare }} Raro
                    </span>
                    <span
                      v-if="row.equipment_summary.uncommon > 0"
                      class="rounded border border-[#4ade80]/35 bg-[#4ade80]/10 px-1.5 py-0.5 text-xs font-semibold text-[#67e896] tabular-nums"
                    >
                      {{ row.equipment_summary.uncommon }} Verde
                    </span>
                    <span class="text-xs text-[#7e89a6] tabular-nums">
                      ({{ row.equipment_summary.total }} pzas)
                    </span>
                  </div>
                  <div v-if="row.equipment_summary.notable?.length" class="flex flex-wrap gap-1">
                    <a
                      v-for="item in row.equipment_summary.notable.slice(0, 2)"
                      :key="item.id"
                      :href="wowheadItemUrl(item.id)"
                      target="_blank"
                      rel="noopener noreferrer"
                      class="inline-flex max-w-[195px] items-center gap-1 rounded border px-1.5 py-0.5 text-xs font-semibold transition"
                      :class="wowQualityPillClass(item.quality)"
                    >
                      <img
                        v-if="item.icon"
                        :src="item.icon"
                        alt=""
                        aria-hidden="true"
                        width="14"
                        height="14"
                        loading="lazy"
                        class="h-3.5 w-3.5 shrink-0 rounded-xs object-cover"
                      />
                      <span class="truncate">[{{ item.name }}]</span>
                    </a>
                  </div>
                </div>
                <RouterLink
                  v-else
                  :to="characterSheetPath(row.name_key)"
                  :aria-label="`Consultar equipo en vivo de ${row.name}`"
                  class="text-xs text-[#8d98b5] transition hover:text-[#ebd074] hover:underline"
                >
                  Consultar en vivo →
                </RouterLink>
              </td>

              <!-- Acciones -->
              <td class="px-4 py-3.5 text-right">
                <div class="inline-flex flex-wrap items-center justify-end gap-1.5">
                  <RouterLink
                    :to="characterSheetPath(row.name_key)"
                    :aria-label="`Ver ficha de ${row.name}`"
                    class="btn-outline-gold inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
                  >
                    <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                    Ver ficha
                  </RouterLink>

                  <RouterLink
                    v-if="row.ownerId"
                    :to="`/logros?miembro=${encodeURIComponent(row.ownerId)}`"
                    :aria-label="`${row.achievementPoints} pts — Ver logros de ${row.ownerName || row.name}`"
                    class="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/35 bg-[#d4af37]/10 px-2 py-1.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums transition hover:border-[#ebd074] hover:bg-[#d4af37]/20"
                    title="Ver logros de esta cuenta"
                  >
                    <Trophy class="h-3.5 w-3.5" aria-hidden="true" />
                    {{ row.achievementPoints }} pts
                  </RouterLink>

                  <RouterLink
                    v-if="row.book"
                    :to="`/libro/${row.book.id}`"
                    :aria-label="`Libro de ${row.name}`"
                    class="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2 py-1.5 text-xs font-semibold text-[#ebd074] transition hover:border-[#ebd074]/55"
                    title="Leer Grimorio en la Biblioteca"
                  >
                    <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
                    Libro
                  </RouterLink>

                  <RouterLink
                    v-else-if="auth.isAdmin"
                    :to="`/mi-cuenta?tab=libro&pj=${encodeURIComponent(row.name_key)}`"
                    :aria-label="`Crear libro para ${row.name}`"
                    class="inline-flex items-center gap-1 rounded-lg border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-1.5 text-xs font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/25"
                    title="Crear y asignar un Grimorio para este personaje"
                  >
                    <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
                    + Libro
                  </RouterLink>

                  <button
                    v-if="!row.claimed && row.rawTracked && auth.isMember"
                    type="button"
                    :disabled="busyKey === row.name_key"
                    class="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-[#0b1020] px-2 py-1.5 text-xs text-[#b7c0d8] transition hover:border-[#ebd074]/55 hover:text-[#ebd074] disabled:opacity-50"
                    title="Vincular este personaje a tu perfil"
                    @click="claimTrackedCharacter(row.rawTracked)"
                  >
                    <Link2 class="h-3.5 w-3.5" aria-hidden="true" />
                    Vincular
                  </button>
                </div>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <!-- =====================================================
         VISTA 2: TARJETAS MINI-ARMERÍA (EQUIPO + STATS + PROFESIONES)
         ===================================================== -->
    <section v-else class="mt-8 space-y-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <p class="text-xs text-[#9da7c0]">
          Vista en miniatura de equipo, estadísticas y profesiones ({{ unifiedRows.length }} personajes). Pasá el mouse por cualquier ranura para ver el ítem en Wowhead Forever.
        </p>
      </div>

      <div class="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3">
        <CharacterMiniCard
          v-for="row in unifiedRows"
          :key="row.key"
          :row="row"
          :is-member="auth.isMember"
          :is-admin="auth.isAdmin"
          :current-user-id="auth.user?.id || ''"
          :members-list="members"
          :busy-key="busyKey"
          :assign-target="adminAssignTarget[row.name_key] || ''"
          @update:assign-target="adminAssignTarget[row.name_key] = $event"
          @claim="claimTrackedCharacter"
          @unlink="unlinkTrackedCharacter"
        />
      </div>
    </section>
  </section>
</template>
