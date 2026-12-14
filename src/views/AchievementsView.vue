<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Award,
  CheckCircle2,
  Crown,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
  Trophy,
  Users,
  X,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { formatRelativeDate } from '@/lib/skins'
import {
  ACHIEVEMENTS,
  ACHIEVEMENT_CATEGORIES,
  TOTAL_ACHIEVEMENT_POINTS,
} from '@/lib/achievements'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const members = ref([])
const summary = ref({
  totalPointsPossible: TOTAL_ACHIEVEMENT_POINTS,
  standardCount: ACHIEVEMENTS.filter((a) => !a.manual).length,
  featsTotal: ACHIEVEMENTS.filter((a) => a.manual).length,
  totalUnlocksGuild: 0,
  membersCount: 0,
})
const loading = ref(true)
const refreshing = ref(false)
const error = ref('')
const notice = ref('')

const selectedMemberId = ref('')
const selectedCategory = ref('all')
const statusFilter = ref('all') // 'all' | 'unlocked' | 'locked'

// Modal Admin para otorgar Proeza de Fuerza
const showGrantModal = ref(false)
const grantUserId = ref('')
const grantAchievementId = ref('feat-founder')
const grantNote = ref('')
const grantAnnounce = ref(true)
const granting = ref(false)
const grantError = ref('')

const manualFeats = computed(() => ACHIEVEMENTS.filter((a) => a.manual))

const selectedMember = computed(() => {
  if (selectedMemberId.value) {
    const found = members.value.find((m) => m.id === selectedMemberId.value)
    if (found) return found
  }
  return members.value[0] || null
})

function isUnlocked(member, achId) {
  return Boolean(member?.unlocked?.[achId])
}

function getUnlockInfo(member, achId) {
  return member?.unlocked?.[achId] || null
}

function getProgress(member, ach) {
  if (ach.manual) {
    return {
      current: isUnlocked(member, ach.id) ? 1 : 0,
      target: 1,
      percent: isUnlocked(member, ach.id) ? 100 : 0,
    }
  }
  const unlocked = isUnlocked(member, ach.id)
  const p = member?.progress?.[ach.id]
  const target = Number(p?.target || ach.target || 1)
  const current = unlocked ? target : Math.min(target, Number(p?.current || 0))
  const percent = Math.min(100, Math.round((current / Math.max(1, target)) * 100))
  return { current, target, percent }
}

const categoryCounts = computed(() => {
  const m = selectedMember.value
  const map = {}
  for (const cat of ACHIEVEMENT_CATEGORIES) {
    const list = ACHIEVEMENTS.filter((a) => a.category === cat.id)
    const done = m ? list.filter((a) => isUnlocked(m, a.id)).length : 0
    map[cat.id] = { done, total: list.length }
  }
  return map
})

const filteredAchievements = computed(() => {
  const m = selectedMember.value
  return ACHIEVEMENTS.filter((ach) => {
    if (selectedCategory.value !== 'all' && ach.category !== selectedCategory.value) return false
    const unlocked = isUnlocked(m, ach.id)
    if (statusFilter.value === 'unlocked' && !unlocked) return false
    if (statusFilter.value === 'locked' && unlocked) return false
    return true
  }).sort((a, b) => {
    // Mostrar primero desbloqueados dentro de la vista filtrada (o mantener orden lógico por categoría)
    if (statusFilter.value === 'all' && selectedCategory.value === 'all') {
      const ua = isUnlocked(m, a.id) ? 1 : 0
      const ub = isUnlocked(m, b.id) ? 1 : 0
      if (ua !== ub) return ub - ua
    }
    return 0
  })
})

const selectedMemberPercent = computed(() => {
  const m = selectedMember.value
  if (!m) return 0
  const max = Math.max(1, summary.value.totalPointsPossible || TOTAL_ACHIEVEMENT_POINTS)
  return Math.min(100, Math.round((m.points / max) * 100))
})

function selectMember(memberId) {
  selectedMemberId.value = memberId
  router.replace({ query: { ...route.query, miembro: memberId } }).catch(() => {})
}

function openGrantModal(prefillMemberId = '') {
  grantError.value = ''
  grantUserId.value = prefillMemberId || selectedMember.value?.id || members.value[0]?.id || ''
  grantAchievementId.value = manualFeats.value[0]?.id || 'feat-founder'
  grantNote.value = ''
  grantAnnounce.value = true
  showGrantModal.value = true
}

async function submitGrantFeat() {
  if (!grantUserId.value || !grantAchievementId.value) return
  granting.value = true
  grantError.value = ''
  notice.value = ''
  try {
    await apiFetch('/api/achievements/grant', {
      method: 'POST',
      body: {
        user_id: grantUserId.value,
        achievement_id: grantAchievementId.value,
        note: grantNote.value,
        announce: grantAnnounce.value,
      },
    })
    showGrantModal.value = false
    notice.value = 'Proeza de Fuerza otorgada y guardada en el historial de la cuenta.'
    await loadAchievements(true)
  } catch (err) {
    grantError.value = err.message || 'No se pudo otorgar la Proeza de Fuerza.'
  } finally {
    granting.value = false
  }
}

async function revokeFeat(memberId, ach) {
  if (!window.confirm(`¿Revocar la Proeza «${ach.title}» de este miembro?`)) return
  error.value = ''
  notice.value = ''
  try {
    await apiFetch('/api/achievements/grant', {
      method: 'DELETE',
      body: { user_id: memberId, achievement_id: ach.id },
    })
    notice.value = `Proeza «${ach.title}» revocada.`
    await loadAchievements(true)
  } catch (err) {
    error.value = err.message || 'No se pudo revocar la Proeza.'
  }
}

async function loadAchievements(force = false) {
  if (force) refreshing.value = true
  else loading.value = true
  error.value = ''
  try {
    const data = await apiFetch('/api/achievements', { force })
    members.value = data.members || []
    if (data.summary) summary.value = data.summary

    const queryMember = String(route.query.miembro || '').trim()
    if (queryMember && members.value.some((m) => m.id === queryMember)) {
      selectedMemberId.value = queryMember
    } else if (!selectedMemberId.value) {
      const own = auth.user?.id && members.value.find((m) => m.id === auth.user.id)
      selectedMemberId.value = own ? own.id : members.value[0]?.id || ''
    }
  } catch (err) {
    error.value = err.message || 'No se pudieron cargar los logros de la hermandad.'
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

watch(
  () => auth.user?.id,
  (uid) => {
    if (uid && !route.query.miembro && members.value.some((m) => m.id === uid)) {
      selectedMemberId.value = uid
    }
  },
)

onMounted(() => loadAchievements())
</script>

<template>
  <div class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <!-- Encabezado -->
    <section class="flex flex-col gap-5 border-b border-[var(--border-gold)] pb-7 lg:flex-row lg:items-end lg:justify-between">
      <div class="max-w-3xl">
        <p class="text-xs font-semibold uppercase tracking-[0.22em] text-[#ebd074]">
          Logros por Cuenta · WoW Forever EU-RP
        </p>
        <h1 class="mt-2 font-display text-3xl font-bold tracking-wide text-[#f3ede0] sm:text-4xl">
          Salón de Logros y Proezas
        </h1>
        <p class="mt-2.5 text-sm leading-relaxed text-[#b7c0d8]">
          Todos tus personajes vinculados suman progreso juntos. Cada hito de nivel, profesión,
          equipamiento <strong class="text-[#f3ede0]">(incluyendo Tier 0 y Tier 0.5)</strong> o
          Biblioteca se guarda de forma permanente en tu cuenta.
        </p>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <button
          type="button"
          :disabled="refreshing"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold disabled:opacity-60"
          @click="loadAchievements(true)"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': refreshing }" aria-hidden="true" />
          {{ refreshing ? 'Evaluando…' : 'Recalcular logros' }}
        </button>

        <RouterLink
          v-if="auth.isMember"
          to="/miembros"
          class="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#11192d] px-3.5 py-2 text-xs font-semibold text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
        >
          <Users class="h-3.5 w-3.5" aria-hidden="true" />
          Vincular mis PJs
        </RouterLink>

        <button
          v-if="auth.isAdmin"
          type="button"
          class="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs"
          @click="openGrantModal()"
        >
          <Plus class="h-3.5 w-3.5" aria-hidden="true" />
          Otorgar Proeza
        </button>
      </div>
    </section>

    <!-- Avisos -->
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

    <div
      v-if="error"
      role="alert"
      class="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
    >
      {{ error }}
    </div>

    <div v-if="loading" class="py-16 text-center text-sm text-[#9da7c0]">
      Calculando logros y proezas de la hermandad…
    </div>

    <div
      v-else-if="members.length === 0"
      class="grimorio-panel mt-8 rounded-2xl p-12 text-center"
    >
      <Trophy class="mx-auto h-10 w-10 text-[#d4af37]/60" aria-hidden="true" />
      <h2 class="mt-3 font-display text-xl font-bold text-[#ebd074]">
        Todavía no hay cuentas con personajes vinculados
      </h2>
      <p class="mt-2 text-sm text-[#9da7c0]">
        Vinculá tu personaje desde Miembros para empezar a sumar puntos y desbloquear logros automáticamente.
      </p>
      <RouterLink
        to="/miembros"
        class="btn-gold mt-5 inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs"
      >
        Ir a Miembros
      </RouterLink>
    </div>

    <template v-else>
      <!-- Ranking de Cuentas de Starbomb -->
      <section class="mt-7 space-y-3" aria-label="Ranking de logros por cuenta">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <h2 class="inline-flex items-center gap-2 font-display text-base font-bold text-[#ebd074]">
            <Crown class="h-4 w-4" aria-hidden="true" />
            Ranking de Cuentas ({{ members.length }})
          </h2>
          <p class="text-xs text-[#8f9bb8]">
            Hacé clic en un miembro para inspeccionar su progreso y medallas.
          </p>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <button
            v-for="(m, idx) in members"
            :key="m.id"
            type="button"
            class="flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-left transition"
            :class="
              selectedMember?.id === m.id
                ? 'border-[#ebd074] bg-[#d4af37]/16 shadow-[0_8px_22px_-12px_rgba(212,175,55,0.85)]'
                : 'border-white/10 bg-[#10172a]/85 hover:border-[#d4af37]/45'
            "
            @click="selectMember(m.id)"
          >
            <div class="flex items-center gap-3 min-w-0">
              <span
                class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold tabular-nums"
                :class="
                  idx === 0
                    ? 'bg-[#ebd074] text-[#110d04]'
                    : idx === 1
                      ? 'bg-[#cbd5e1] text-[#111827]'
                      : idx === 2
                        ? 'bg-[#d9925c] text-[#110d04]'
                        : 'bg-white/10 text-[#9da7c0]'
                "
              >
                {{ idx + 1 }}
              </span>

              <img
                v-if="m.avatar_url"
                :src="m.avatar_url"
                :alt="m.display_name"
                width="40"
                height="40"
                loading="lazy"
                class="h-10 w-10 shrink-0 rounded-lg border border-[#d4af37]/50 object-cover"
              />
              <div
                v-else
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#19243d] font-display text-xs font-bold text-[#ebd074]"
              >
                {{ m.display_name.slice(0, 2).toUpperCase() }}
              </div>

              <div class="min-w-0">
                <div class="flex items-center gap-1.5">
                  <p class="truncate font-display text-sm font-bold text-[#f3ede0]">
                    {{ m.display_name }}
                  </p>
                  <span
                    v-if="auth.user?.id === m.id"
                    class="badge-spark shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-semibold"
                  >
                    Vos
                  </span>
                </div>
                <p class="text-[11px] text-[#9da7c0] tabular-nums">
                  {{ m.unlocked_count }}/{{ summary.standardCount }} logros
                  <span v-if="m.feats_count > 0" class="text-[#ff70c2]">
                    · ★ {{ m.feats_count }}
                  </span>
                </p>
              </div>
            </div>

            <div class="shrink-0 text-right">
              <p class="font-mono text-base font-bold text-[#ebd074] tabular-nums">{{ m.points }}</p>
              <p class="text-[10px] uppercase tracking-wider text-[#7e89a6]">pts</p>
            </div>
          </button>
        </div>
      </section>

      <!-- Resumen de la Cuenta Seleccionada -->
      <section v-if="selectedMember" class="grimorio-panel mt-7 rounded-2xl p-5 sm:p-6">
        <div class="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between">
          <div class="flex items-center gap-4 min-w-0">
            <img
              v-if="selectedMember.avatar_url"
              :src="selectedMember.avatar_url"
              :alt="selectedMember.display_name"
              width="60"
              height="60"
              class="h-15 w-15 shrink-0 rounded-xl border-2 border-[#d4af37]/65 object-cover shadow-md"
            />
            <div
              v-else
              class="flex h-15 w-15 shrink-0 items-center justify-center rounded-xl border-2 border-[#d4af37]/45 bg-[#19243d] font-display text-xl font-bold text-[#ebd074]"
            >
              {{ selectedMember.display_name.slice(0, 2).toUpperCase() }}
            </div>

            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h2 class="truncate font-display text-2xl font-bold text-[#f3ede0]">
                  {{ selectedMember.display_name }}
                </h2>
                <span class="rounded-full border border-[#ebd074]/45 bg-[#d4af37]/15 px-2.5 py-0.5 font-mono text-xs font-bold text-[#ebd074] tabular-nums">
                  {{ selectedMember.points }} / {{ summary.totalPointsPossible }} pts
                </span>
              </div>
              <p class="mt-1 text-xs text-[#9da7c0]">
                {{ selectedMember.unlocked_count }} de {{ summary.standardCount }} logros desbloqueados
                <span v-if="selectedMember.feats_count > 0" class="text-[#ff8ed0]">
                  · {{ selectedMember.feats_count }}
                  {{ selectedMember.feats_count === 1 ? 'Proeza de Fuerza' : 'Proezas de Fuerza' }}
                </span>
                · {{ selectedMember.character_count }}
                {{ selectedMember.character_count === 1 ? 'personaje sumando' : 'personajes sumando' }}
              </p>
            </div>
          </div>

          <!-- Barra global de la cuenta -->
          <div class="w-full max-w-sm space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-semibold text-[#c3cbe0]">Progreso total de la cuenta</span>
              <span class="font-mono font-bold text-[#ebd074] tabular-nums">{{ selectedMemberPercent }}%</span>
            </div>
            <div class="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                class="h-full rounded-full bg-gradient-to-r from-[#c89d28] via-[#ebd074] to-emerald-400 transition-all duration-300"
                :style="{ width: `${selectedMemberPercent}%` }"
              />
            </div>
          </div>
        </div>

        <!-- Últimos logros obtenidos -->
        <div
          v-if="selectedMember.recent_unlocks?.length"
          class="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4"
        >
          <span class="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7e89a6]">
            Recientes
          </span>
          <span
            v-for="rec in selectedMember.recent_unlocks"
            :key="rec.achievement_id"
            class="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/35 bg-[#0b1020]/80 px-2.5 py-1 text-xs text-[#f3ede0]"
          >
            <img
              :src="rec.icon"
              alt=""
              aria-hidden="true"
              width="16"
              height="16"
              loading="lazy"
              class="h-4 w-4 rounded-xs object-cover"
            />
            <span class="font-semibold">{{ rec.title }}</span>
            <span v-if="rec.points > 0" class="font-mono text-[10px] text-[#ebd074]">+{{ rec.points }}</span>
            <span v-else class="text-[10px] text-[#ff8ed0]">★</span>
          </span>
        </div>
      </section>

      <!-- Filtros de Categoría y Estado -->
      <section class="mt-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap items-center gap-1.5" role="tablist" aria-label="Categorías de logros">
          <button
            type="button"
            role="tab"
            :aria-selected="selectedCategory === 'all'"
            class="rounded-xl border px-3 py-1.5 text-xs font-semibold transition"
            :class="
              selectedCategory === 'all'
                ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                : 'border-white/10 bg-[#10172a] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="selectedCategory = 'all'"
          >
            Todos ({{ ACHIEVEMENTS.length }})
          </button>

          <button
            v-for="cat in ACHIEVEMENT_CATEGORIES"
            :key="cat.id"
            type="button"
            role="tab"
            :aria-selected="selectedCategory === cat.id"
            class="rounded-xl border px-3 py-1.5 text-xs font-semibold transition"
            :class="
              selectedCategory === cat.id
                ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c]'
                : 'border-white/10 bg-[#10172a] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="selectedCategory = cat.id"
          >
            {{ cat.label }}
            <span class="ml-1 font-mono text-[10px] opacity-80 tabular-nums">
              {{ categoryCounts[cat.id]?.done || 0 }}/{{ categoryCounts[cat.id]?.total || 0 }}
            </span>
          </button>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            v-for="st in [
              { id: 'all', label: 'Todos' },
              { id: 'unlocked', label: 'Desbloqueados' },
              { id: 'locked', label: 'Pendientes' },
            ]"
            :key="st.id"
            type="button"
            class="rounded-full px-3 py-1 text-xs font-semibold transition"
            :class="
              statusFilter === st.id
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0b1020] text-[#9da7c0] hover:border-[#d4af37]/45'
            "
            @click="statusFilter = st.id"
          >
            {{ st.label }}
          </button>
        </div>
      </section>

      <!-- Grilla de Logros -->
      <section class="mt-6 grid grid-cols-1 gap-4 lg:grid-cols-2">
        <article
          v-for="ach in filteredAchievements"
          :key="ach.id"
          class="flex items-start gap-4 rounded-2xl border p-4 sm:p-5 transition"
          :class="
            isUnlocked(selectedMember, ach.id)
              ? ach.manual
                ? 'border-[#e80088]/55 bg-gradient-to-br from-[#1b122b]/95 to-[#12192f]/95 shadow-[0_8px_28px_-14px_rgba(232,0,136,0.55)]'
                : 'border-[#d4af37]/55 bg-gradient-to-br from-[#181f36]/95 to-[#101629]/95 shadow-[0_8px_24px_-14px_rgba(212,175,55,0.55)]'
              : 'border-white/10 bg-[#0d1324]/75 opacity-85'
          "
        >
          <!-- Ícono oficial de WoW -->
          <div class="relative shrink-0">
            <img
              :src="ach.icon"
              alt=""
              aria-hidden="true"
              width="52"
              height="52"
              loading="lazy"
              class="h-13 w-13 rounded-xl border-2 object-cover"
              :class="
                isUnlocked(selectedMember, ach.id)
                  ? ach.manual
                    ? 'border-[#ff70c2] shadow-[0_0_12px_-2px_rgba(255,112,194,0.7)]'
                    : 'border-[#ebd074] shadow-[0_0_12px_-2px_rgba(235,208,116,0.65)]'
                  : 'border-white/15 grayscale opacity-55'
              "
            />
            <span
              v-if="isUnlocked(selectedMember, ach.id)"
              class="absolute -right-1.5 -bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-[#0b1020] bg-emerald-400 text-[#07150e]"
              aria-hidden="true"
            >
              <CheckCircle2 class="h-3.5 w-3.5" />
            </span>
            <span
              v-else
              class="absolute -right-1.5 -bottom-1.5 flex h-5 w-5 items-center justify-center rounded-full border border-white/15 bg-[#0b1020] text-[#7e89a6]"
              aria-hidden="true"
            >
              <Lock class="h-3 w-3" />
            </span>
          </div>

          <!-- Contenido del logro -->
          <div class="min-w-0 flex-1">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <h3
                    class="font-display text-base font-bold"
                    :class="isUnlocked(selectedMember, ach.id) ? 'text-[#f3ede0]' : 'text-[#b7c0d8]'"
                  >
                    {{ ach.title }}
                  </h3>
                  <span
                    v-if="ach.manual"
                    class="badge-spark rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    Proeza de Fuerza
                  </span>
                </div>
                <p class="mt-1 text-xs leading-relaxed text-[#9da7c0]">
                  {{ ach.description }}
                </p>
                <p
                  v-if="ach.rewardLabel"
                  class="mt-1.5 inline-flex items-center gap-1 rounded-full border border-[#d4af37]/35 bg-[#d4af37]/10 px-2.5 py-0.5 text-[10px] font-semibold text-[#ebd074]"
                >
                  ✦ Recompensa: {{ ach.rewardLabel }}
                </p>
              </div>

              <!-- Escudo de Puntos -->
              <div
                v-if="!ach.manual"
                class="flex shrink-0 flex-col items-center justify-center rounded-xl border px-2.5 py-1.5 text-center"
                :class="
                  isUnlocked(selectedMember, ach.id)
                    ? 'border-[#ebd074]/55 bg-[#d4af37]/18 text-[#ebd074]'
                    : 'border-white/15 bg-[#0b1020] text-[#b4bfd8]'
                "
              >
                <span class="font-mono text-sm font-bold leading-none tabular-nums">{{ ach.points }}</span>
                <span class="mt-0.5 text-[9px] uppercase tracking-wider">pts</span>
              </div>
              <div
                v-else
                class="flex shrink-0 items-center justify-center rounded-xl border border-[#e80088]/35 bg-[#e80088]/12 p-2 text-[#ff8ed0]"
                title="Proeza de Fuerza"
              >
                <Sparkles class="h-4 w-4" aria-hidden="true" />
              </div>
            </div>

            <!-- Estado: Desbloqueado vs Barra de Progreso -->
            <div v-if="isUnlocked(selectedMember, ach.id)" class="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-[11px]">
              <div class="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-emerald-300">
                <span class="inline-flex items-center gap-1 font-semibold">
                  <Award class="h-3.5 w-3.5" aria-hidden="true" />
                  Desbloqueado
                  <template v-if="getUnlockInfo(selectedMember, ach.id)?.unlocked_at">
                    · {{ formatRelativeDate(getUnlockInfo(selectedMember, ach.id).unlocked_at) }}
                  </template>
                </span>
                <span
                  v-if="getUnlockInfo(selectedMember, ach.id)?.character_name && !ach.manual"
                  class="text-[#c3cbe0]"
                >
                  con <strong class="text-[#ebd074]">{{ getUnlockInfo(selectedMember, ach.id).character_name }}</strong>
                </span>
                <span
                  v-if="getUnlockInfo(selectedMember, ach.id)?.granted_by"
                  class="text-[#ff9ed8]"
                >
                  por {{ getUnlockInfo(selectedMember, ach.id).granted_by }}
                </span>
              </div>

              <button
                v-if="ach.manual && auth.isAdmin"
                type="button"
                class="inline-flex items-center gap-1 rounded-md border border-rose-400/35 bg-rose-500/10 px-2 py-0.5 text-[10px] font-semibold text-rose-200 transition hover:bg-rose-500/20"
                @click="revokeFeat(selectedMember.id, ach)"
              >
                <Trash2 class="h-3 w-3" aria-hidden="true" />
                Revocar
              </button>

              <p
                v-if="getUnlockInfo(selectedMember, ach.id)?.note"
                class="w-full italic text-[#d6dced]"
              >
                «{{ getUnlockInfo(selectedMember, ach.id).note }}»
              </p>
            </div>

            <div v-else-if="!ach.manual" class="mt-3 space-y-1.5">
              <div class="flex items-center justify-between text-[11px]">
                <span class="text-[#7e89a6]">Progreso en la cuenta</span>
                <span class="font-mono font-semibold text-[#c3cbe0] tabular-nums">
                  {{ getProgress(selectedMember, ach).current }} / {{ getProgress(selectedMember, ach).target }} {{ ach.unit }}
                </span>
              </div>
              <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  class="h-full rounded-full bg-gradient-to-r from-[#8b6b1e] to-[#ebd074]"
                  :style="{ width: `${getProgress(selectedMember, ach).percent}%` }"
                />
              </div>
            </div>

            <div v-else class="mt-3 flex items-center justify-between border-t border-white/8 pt-2 text-[11px] text-[#7e89a6]">
              <span>Otorgada manualmente por Oficiales de Starbomb</span>
              <button
                v-if="auth.isAdmin"
                type="button"
                class="font-semibold text-[#ebd074] hover:underline"
                @click="openGrantModal(selectedMember.id)"
              >
                Otorgar →
              </button>
            </div>
          </div>
        </article>
      </section>
    </template>

    <!-- Modal Admin: Otorgar Proeza de Fuerza -->
    <div
      v-if="showGrantModal && auth.isAdmin"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Otorgar Proeza de Fuerza"
      @click.self="showGrantModal = false"
    >
      <div class="grimorio-panel w-full max-w-lg rounded-2xl overflow-hidden">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] px-6 py-4">
          <div class="flex items-center gap-2">
            <Sparkles class="h-5 w-5 text-[#ff70c2]" aria-hidden="true" />
            <h3 class="font-display text-lg font-bold text-[#ebd074]">Otorgar Proeza de Fuerza</h3>
          </div>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:bg-white/10 hover:text-white"
            aria-label="Cerrar modal"
            @click="showGrantModal = false"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <form class="space-y-4 px-6 py-5" @submit.prevent="submitGrantFeat">
          <div
            v-if="grantError"
            role="alert"
            class="rounded-xl border border-rose-400/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-200"
          >
            {{ grantError }}
          </div>

          <div>
            <label for="grant-member" class="block text-xs font-semibold uppercase tracking-wider text-[#9da7c0]">
              Miembro de Starbomb
            </label>
            <select id="grant-member" v-model="grantUserId" class="grimorio-input mt-1.5" required>
              <option v-for="m in members" :key="m.id" :value="m.id">
                {{ m.display_name }}
              </option>
            </select>
          </div>

          <div>
            <label for="grant-feat" class="block text-xs font-semibold uppercase tracking-wider text-[#9da7c0]">
              Proeza de Fuerza
            </label>
            <select id="grant-feat" v-model="grantAchievementId" class="grimorio-input mt-1.5" required>
              <option v-for="feat in manualFeats" :key="feat.id" :value="feat.id">
                {{ feat.title }}
              </option>
            </select>
          </div>

          <div>
            <label for="grant-note" class="block text-xs font-semibold uppercase tracking-wider text-[#9da7c0]">
              Dedicatoria o motivo (opcional)
            </label>
            <textarea
              id="grant-note"
              v-model="grantNote"
              rows="3"
              maxlength="220"
              placeholder="Ej: Por liderar la expedición nocturna en Crestagrana…"
              class="grimorio-input mt-1.5 text-xs"
            />
          </div>

          <label class="flex cursor-pointer items-center gap-2 text-xs text-[#c3cbe0]">
            <input v-model="grantAnnounce" type="checkbox" class="h-4 w-4 accent-[#d4af37]" />
            Publicar anuncio automáticamente en Crónicas
          </label>

          <div class="flex items-center justify-end gap-2.5 border-t border-white/10 pt-4">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs font-medium text-[#c3cbe0] hover:bg-white/5"
              @click="showGrantModal = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="granting"
              class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-60"
            >
              {{ granting ? 'Otorgando…' : 'Otorgar Proeza' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </div>
</template>
