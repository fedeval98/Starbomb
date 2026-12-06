<script setup>
import { ref, computed, watch, defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  ArrowLeft,
  ArrowUpRight,
  BookOpen,
  ChevronDown,
  ExternalLink,
  Heart,
  Lock,
  Mail,
  RefreshCw,
  ScrollText,
  Search,
  Shield,
  Sparkles,
  Swords,
  Trophy,
  User,
  Wrench,
  Zap,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { formatRelativeDate } from '@/lib/skins'
import {
  WOW_EQUIP_LEFT_SLOTS,
  WOW_EQUIP_RIGHT_SLOTS,
  WOW_EQUIP_WEAPON_SLOTS,
  getProfessionIconUrl,
  parseChronicleBlocks,
  wowClassColorClass,
  wowQualityClass,
  wowQualityLabelEs,
  wowQualityPillClass,
  wowQualitySlotClass,
  wowheadItemUrl,
} from '@/lib/wowhead'
import WowRoleBadge from '@/components/WowRoleBadge.vue'

const WowTalentTrees = defineAsyncComponent(() => import('@/components/WowTalentTrees.vue'))

const route = useRoute()
const router = useRouter()

const character = ref(null)
const book = ref(null)
const chronicles = ref([])
const achievements = ref(null)
const loading = ref(true)
const refreshing = ref(false)
const error = ref('')
const renderFallback = ref(false)

// Desplegable de recetas aprendidas por profesión (Blizzard API WoW Forever)
const expandedProfId = ref('')
const recipesByProf = ref({})
const loadingProfRecipes = ref('')
const recipeSearch = ref('')

async function toggleProfessionRecipes(prof) {
  if (!prof?.id || !character.value?.name_key) return
  if (expandedProfId.value === prof.id) {
    expandedProfId.value = ''
    return
  }
  expandedProfId.value = prof.id
  recipeSearch.value = ''
  if (recipesByProf.value[prof.id]) return

  loadingProfRecipes.value = prof.id
  try {
    const data = await apiFetch(
      `/api/characters/${encodeURIComponent(character.value.name_key)}/recipes?profession=${encodeURIComponent(prof.id)}`,
    )
    recipesByProf.value = {
      ...recipesByProf.value,
      [prof.id]: data.recipes || [],
    }
  } catch {
    recipesByProf.value = {
      ...recipesByProf.value,
      [prof.id]: [],
    }
  } finally {
    loadingProfRecipes.value = ''
  }
}

function filteredRecipesFor(profId) {
  const list = recipesByProf.value[profId] || []
  const q = recipeSearch.value
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  if (!q) return list
  return list.filter((r) => {
    const hay = `${r.name || ''} ${r.name_en || ''} ${(r.reagents || []).map((rg) => rg.name).join(' ')}`
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    return hay.includes(q)
  })
}

function buildBoardRequestLink(rec, prof) {
  const params = new URLSearchParams()
  params.set('pedir', rec.name)
  if (rec.crafted_item_id) params.set('itemId', String(rec.crafted_item_id))
  if (prof?.name) params.set('cat', prof.name)
  if (character.value?.display_name) params.set('crafter', character.value.display_name)
  return `/?${params.toString()}#tablon`
}
const activeTab = ref('armory') // 'armory' | 'talents'

function guildRankLabel(rank) {
  if (rank === 0) return 'Maestro de Hermandad'
  if (rank === 1) return 'Oficial'
  if (rank === 2) return 'Veterano'
  return ''
}

function professionPercent(prof) {
  const max = Math.max(1, Number(prof.maxSkill || 300))
  return Math.min(100, Math.round((Number(prof.skill || 0) / max) * 100))
}

function getSlotItem(slotKey) {
  return character.value?.equipment?.[slotKey] || null
}

function categoryMeta(cat) {
  if (cat === 'equipo') return { label: 'Equipo', cls: 'border-[#4fb2ff]/40 bg-[#4fb2ff]/12 text-[#7bc5ff]' }
  if (cat === 'progreso') return { label: 'Progreso', cls: 'border-emerald-400/35 bg-emerald-500/12 text-emerald-300' }
  if (cat === 'combate') return { label: 'Combate', cls: 'border-rose-400/35 bg-rose-500/12 text-rose-300' }
  if (cat === 'taberna') return { label: 'Hermandad', cls: 'border-[#d4af37]/40 bg-[#d4af37]/12 text-[#ebd074]' }
  return { label: 'Crónica', cls: 'border-white/15 bg-white/5 text-[#c3cbe0]' }
}

const primaryStats = computed(() => {
  const s = character.value?.stats
  if (!s) return []
  return [
    { label: 'Fuerza', value: s.strength },
    { label: 'Agilidad', value: s.agility },
    { label: 'Intelecto', value: s.intellect },
    { label: 'Aguante', value: s.stamina },
    { label: 'Espíritu', value: s.spirit },
    { label: 'Armadura', value: s.armor },
  ].filter((row) => row.value > 0)
})

const secondaryStats = computed(() => {
  const s = character.value?.stats
  if (!s) return []
  return [
    s.attackPower > 0 ? { label: 'Poder de ataque', value: s.attackPower } : null,
    s.spellPower > 0 ? { label: 'Poder con hechizos', value: s.spellPower } : null,
    s.meleeCrit > 0 ? { label: 'Crítico cuerpo a cuerpo', value: `${s.meleeCrit}%` } : null,
    s.spellCrit > 0 ? { label: 'Crítico con hechizos', value: `${s.spellCrit}%` } : null,
    s.dodge > 0 ? { label: 'Esquivar', value: `${s.dodge}%` } : null,
    s.parry > 0 ? { label: 'Parar', value: `${s.parry}%` } : null,
    s.block > 0 ? { label: 'Bloquear', value: `${s.block}%` } : null,
  ].filter(Boolean)
})

const qualityBreakdown = computed(() => {
  const sum = character.value?.equipment_summary
  if (!sum) return []
  return [
    { key: 'LEGENDARY', label: 'Legendario', count: sum.legendary || 0 },
    { key: 'EPIC', label: 'Épico', count: sum.epic || 0 },
    { key: 'RARE', label: 'Raro', count: sum.rare || 0 },
    { key: 'UNCOMMON', label: 'Poco común', count: sum.uncommon || 0 },
    { key: 'COMMON', label: 'Común', count: sum.common || 0 },
  ].filter((q) => q.count > 0)
})

const achievementsLink = computed(() =>
  achievements.value?.ownerId
    ? `/logros?miembro=${encodeURIComponent(achievements.value.ownerId)}`
    : '/logros',
)

const achievementsPercent = computed(() => {
  const a = achievements.value
  if (!a || !a.totalPointsPossible) return 0
  return Math.min(100, Math.round((a.points / a.totalPointsPossible) * 100))
})

const talentTotalPoints = computed(() => Number(character.value?.talents?.totalPoints || 0))

const isProfileHidden = computed(() => {
  const c = character.value
  if (!c) return false
  if (c.blizzard_profile_hidden) return true
  const hasEquip = (c.equipment_summary?.total || 0) > 0
  const hasStats = Boolean(c.stats && Object.keys(c.stats).length > 0)
  const hasTalents = Boolean(c.talents && Number(c.talents.totalPoints || 0) > 0)
  const hasProfs = (c.professions?.length || 0) > 0
  return c.level > 0 && !hasEquip && !hasStats && !hasTalents && !hasProfs
})

function setProfileTab(nextTab) {
  activeTab.value = nextTab
  router
    .replace({ query: { ...route.query, tab: nextTab === 'talents' ? 'talentos' : undefined } })
    .catch(() => {})
}

async function loadCharacterSheet(force = false) {
  const rawKey = String(route.params.nameKey || '').trim()
  if (!rawKey) return
  if (force) refreshing.value = true
  else loading.value = true
  error.value = ''
  renderFallback.value = false
  expandedProfId.value = ''
  recipesByProf.value = {}
  recipeSearch.value = ''

  try {
    const data = await apiFetch(`/api/characters/${encodeURIComponent(rawKey)}`, { force })
    character.value = data.character || null
    book.value = data.book || null
    chronicles.value = data.chronicles || []
    achievements.value = data.achievements || null
  } catch (err) {
    error.value = err.message || 'No se pudo cargar la ficha del personaje.'
    character.value = null
    achievements.value = null
  } finally {
    loading.value = false
    refreshing.value = false
  }
}

watch(
  () => route.query.tab,
  (t) => {
    activeTab.value = t === 'talentos' ? 'talents' : 'armory'
  },
  { immediate: true },
)

watch(
  () => route.params.nameKey,
  () => loadCharacterSheet(false),
  { immediate: true },
)
</script>

<template>
  <div class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <!-- Barra superior de navegación -->
    <div class="flex flex-wrap items-center justify-between gap-3 pb-6">
      <RouterLink
        to="/miembros"
        class="inline-flex items-center gap-2 rounded-full border border-white/12 bg-[#11192d] px-4 py-2 text-xs font-semibold text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
      >
        <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
        Volver a Miembros
      </RouterLink>

      <div v-if="character" class="flex flex-wrap items-center gap-2.5">
        <span
          class="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#11192d] px-3.5 py-1.5 text-xs text-[#9da7c0]"
        >
          <span
            class="h-2 w-2 rounded-full"
            :class="
              character.live_synced
                ? 'bg-emerald-400 shadow-[0_0_8px_#34d399]'
                : isProfileHidden
                  ? 'bg-amber-400 shadow-[0_0_8px_#fbbf24]'
                  : 'bg-[#d4af37]'
            "
          />
          {{
            character.live_synced
              ? 'Blizzard API · En vivo'
              : isProfileHidden
                ? 'Perfil privado en Battle.net'
                : 'Snapshot Starbomb'
          }}
          <template v-if="character.last_seen_at">
            · {{ formatRelativeDate(character.last_seen_at) }}
          </template>
        </span>

        <button
          type="button"
          :disabled="refreshing"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold disabled:opacity-60"
          @click="loadCharacterSheet(true)"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': refreshing }" aria-hidden="true" />
          {{ refreshing ? 'Actualizando…' : 'Actualizar ficha' }}
        </button>

        <RouterLink
          v-if="book"
          :to="`/libro/${book.id}`"
          class="btn-gold inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs"
        >
          <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
          Leer Grimorio
        </RouterLink>
      </div>
    </div>

    <!-- Estado cargando / error -->
    <div v-if="loading" class="grimorio-panel rounded-2xl py-20 text-center text-sm text-[#9da7c0]">
      Consultando la Armería y crónicas del personaje en WoW Forever…
    </div>

    <div
      v-else-if="error || !character"
      class="grimorio-panel rounded-2xl p-10 text-center"
      role="alert"
    >
      <Shield class="mx-auto h-10 w-10 text-[#d4af37]/60" aria-hidden="true" />
      <h1 class="mt-3 font-display text-2xl font-bold text-[#f3ede0]">Ficha no encontrada</h1>
      <p class="mt-2 text-sm text-[#9da7c0]">
        {{ error || 'Este personaje no figura en el registro actual de Starbomb.' }}
      </p>
      <RouterLink
        to="/miembros"
        class="btn-gold mt-6 inline-flex items-center gap-2 rounded-full px-5 py-2 text-xs"
      >
        <ArrowLeft class="h-3.5 w-3.5" aria-hidden="true" />
        Ir al listado de Miembros
      </RouterLink>
    </div>

    <!-- Ficha Unificada -->
    <template v-else>
      <!-- Encabezado de Identidad -->
      <section class="grimorio-panel rounded-2xl p-6 sm:p-7">
        <div class="flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div class="flex items-center gap-4 min-w-0">
            <div class="relative shrink-0">
              <img
                v-if="character.avatar_url"
                :src="character.avatar_url"
                :alt="character.display_name"
                width="72"
                height="72"
                class="h-18 w-18 shrink-0 rounded-2xl border-2 border-[#d4af37]/65 bg-[#0a0f1e] object-cover shadow-lg"
              />
              <div
                v-else
                class="flex h-18 w-18 shrink-0 items-center justify-center rounded-2xl border-2 border-[#d4af37]/45 bg-[#19243d] font-display text-2xl font-bold text-[#ebd074]"
              >
                {{ character.display_name.slice(0, 2).toUpperCase() }}
              </div>
              <WowRoleBadge
                :role="character.role"
                :spec-name="character.spec_name"
                :points-split="character.points_split"
                size="md"
                class="absolute -top-2 -left-2"
              />
            </div>

            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2.5">
                <h1 class="truncate font-display text-2xl font-bold text-[#f3ede0] sm:text-3xl">
                  {{ character.display_name }}
                </h1>
                <span
                  v-if="character.level > 0"
                  class="rounded-lg border border-[#ebd074]/55 bg-[#d4af37]/18 px-2.5 py-0.5 text-xs font-bold text-[#ebd074] tabular-nums"
                >
                  Nivel {{ character.level }}
                </span>
                <WowRoleBadge
                  :role="character.role"
                  :spec-name="character.spec_name"
                  :points-split="character.points_split"
                  variant="pill"
                />
                <span
                  v-if="guildRankLabel(character.guild_rank)"
                  class="badge-spark rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
                >
                  {{ guildRankLabel(character.guild_rank) }}
                </span>
              </div>

              <p class="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-[#b7c0d8]">
                <span v-if="character.race">{{ character.race }}</span>
                <span v-if="character.race && character.class_name" class="text-[#7e89a6]">·</span>
                <span v-if="character.class_name" class="font-semibold" :class="wowClassColorClass(character.class_name)">
                  {{ character.class_name }}
                </span>
                <span v-if="character.title" class="text-[#9da7c0]">— {{ character.title }}</span>
              </p>

              <p v-if="character.owner" class="mt-1 inline-flex items-center gap-1.5 text-xs text-[#9da7c0]">
                <User class="h-3.5 w-3.5 text-[#d4af37]" aria-hidden="true" />
                Miembro de Starbomb:
                <strong class="font-semibold text-[#f3ede0]">{{ character.owner.display_name }}</strong>
              </p>
            </div>
          </div>

          <!-- KPIs rápidos del personaje -->
          <div class="flex flex-wrap items-center gap-3 border-t border-white/10 pt-4 md:border-t-0 md:pt-0">
            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 px-3.5 py-2 text-center">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-[#7e89a6]">Piezas</p>
              <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                {{ character.equipment_summary?.total || 0 }}<span class="text-xs font-normal text-[#7e89a6]">/17</span>
              </p>
            </div>
            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 px-3.5 py-2 text-center">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-[#7e89a6]">Profesiones</p>
              <p class="mt-0.5 text-lg font-bold text-[#ebd074] tabular-nums">
                {{ character.professions?.length || 0 }}
              </p>
            </div>
            <RouterLink
              v-if="achievements"
              :to="achievementsLink"
              class="group rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/12 px-3.5 py-2 text-center transition hover:border-[#ebd074] hover:bg-[#d4af37]/20"
              title="Ver logros completos"
            >
              <p class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#ebd074]">
                <Trophy class="h-3 w-3" aria-hidden="true" />
                Logros
              </p>
              <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                {{ achievements.points }} <span class="text-xs font-normal text-[#ebd074]">pts</span>
              </p>
            </RouterLink>
            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 px-3.5 py-2 text-center">
              <p class="text-[10px] font-semibold uppercase tracking-wider text-[#7e89a6]">Crónicas</p>
              <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                {{ chronicles.length }}
              </p>
            </div>
          </div>
        </div>
      </section>

      <!-- Aviso de perfil privado en Battle.net -->
      <aside
        v-if="isProfileHidden"
        role="status"
        class="mt-5 rounded-2xl border border-amber-400/35 bg-gradient-to-br from-amber-500/12 via-[#151c2e]/95 to-[#0d1323]/95 p-5 shadow-[0_12px_32px_-18px_rgba(245,158,11,0.45)]"
      >
        <div class="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
          <div class="flex items-start gap-3.5">
            <div
              class="mt-0.5 flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-amber-400/40 bg-amber-500/15 text-amber-300"
            >
              <Lock class="h-5 w-5" aria-hidden="true" />
            </div>
            <div class="space-y-1.5">
              <h2 class="font-display text-base font-bold text-[#f7e29c]">
                Perfil oculto en la Armería de Battle.net
              </h2>
              <p class="max-w-2xl text-xs leading-relaxed text-[#cfd6ea] sm:text-sm">
                <strong class="font-semibold text-[#f3ede0]">{{ character.display_name }}</strong>
                figura en el roster oficial de Starbomb, pero Blizzard no está compartiendo su
                equipo, estadísticas, profesiones ni talentos porque la cuenta tiene desactivado el
                permiso de datos públicos.
              </p>
              <ol class="mt-2 list-decimal space-y-1 pl-4 text-xs text-[#b7c0d8]">
                <li>
                  Si este es tu personaje, abrí
                  <strong class="text-[#f3ede0]">Privacidad de Battle.net</strong> y activá
                  <strong class="text-[#ebd074]">«Compartir datos de juego»</strong>.
                </li>
                <li>
                  Entrá al juego con {{ character.display_name }} y desconectá de forma normal para
                  que Blizzard publique el perfil.
                </li>
                <li>
                  Volvé a esta ficha y tocá <strong class="text-[#f3ede0]">«Actualizar ficha»</strong>.
                </li>
              </ol>
            </div>
          </div>

          <a
            href="https://account.battle.net/privacy"
            target="_blank"
            rel="noopener noreferrer"
            class="btn-outline-gold inline-flex shrink-0 items-center justify-center gap-1.5 self-start rounded-full px-4 py-2 text-xs font-semibold md:self-center"
          >
            Privacidad de Battle.net
            <ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
          </a>
        </div>
      </aside>

      <!-- Pestañas del Perfil: Armería vs Talentos -->
      <div
        class="mt-6 flex flex-wrap items-center gap-2 border-b border-[var(--border-gold)] pb-3"
        role="tablist"
        aria-label="Secciones de la ficha del personaje"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'armory'"
          class="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition"
          :class="
            activeTab === 'armory'
              ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
              : 'border-white/10 bg-[#11192d]/80 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
          "
          @click="setProfileTab('armory')"
        >
          <Swords class="h-4 w-4" aria-hidden="true" />
          Armería y Perfil
        </button>

        <button
          type="button"
          role="tab"
          :aria-selected="activeTab === 'talents'"
          class="inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold transition"
          :class="
            activeTab === 'talents'
              ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
              : 'border-white/10 bg-[#11192d]/80 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
          "
          @click="setProfileTab('talents')"
        >
          <Sparkles class="h-4 w-4" aria-hidden="true" />
          Talentos
          <span
            v-if="character.points_split"
            class="rounded-md bg-[#0a0f1e]/85 px-1.5 py-0.5 font-mono text-xs text-[#ebd074] tabular-nums"
          >
            {{ character.points_split }}
          </span>
          <span
            v-else-if="talentTotalPoints > 0"
            class="rounded-md bg-[#0a0f1e]/85 px-1.5 py-0.5 font-mono text-xs text-[#ebd074] tabular-nums"
          >
            {{ talentTotalPoints }} pts
          </span>
        </button>
      </div>

      <!-- =====================================================
           PESTAÑA 2: ÁRBOLES DE TALENTOS CLÁSICOS DE WOW (4×7 CON ÍCONOS)
           ===================================================== -->
      <WowTalentTrees
        v-if="activeTab === 'talents'"
        :class-name="character.class_name"
        :character-level="character.level"
        :character-role="character.role"
        :talents="character.talents"
      />

      <!-- =====================================================
           PESTAÑA 1: ARMERÍA + STATS + PROFESIONES + LOGROS + CRÓNICAS
           ===================================================== -->
      <template v-else>
      <section class="grimorio-panel mt-6 rounded-2xl p-5 sm:p-6">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-gold)] pb-4">
          <div class="flex items-center gap-2.5">
            <Swords class="h-5 w-5 text-[#ebd074]" aria-hidden="true" />
            <div>
              <h2 class="font-display text-xl font-bold text-[#ebd074]">
                Armería y Equipamiento en Vivo
              </h2>
              <p class="text-xs text-[#9da7c0]">
                Pasá el mouse por cualquier pieza para ver sus estadísticas completas en Wowhead Forever o hacé clic para abrirla.
              </p>
            </div>
          </div>

          <div v-if="qualityBreakdown.length" class="flex flex-wrap items-center gap-1.5">
            <span
              v-for="q in qualityBreakdown"
              :key="q.key"
              class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tabular-nums"
              :class="wowQualityPillClass(q.key)"
            >
              {{ q.count }} {{ q.label }}
            </span>
          </div>
        </div>

        <div class="mt-6 grid grid-cols-1 gap-5 lg:grid-cols-12 lg:items-start">
          <!-- Columna izquierda: 8 ranuras de armadura superior -->
          <div class="space-y-2.5 lg:col-span-4">
            <template v-for="slot in WOW_EQUIP_LEFT_SLOTS" :key="slot.key">
              <a
                v-if="getSlotItem(slot.key)"
                :href="wowheadItemUrl(getSlotItem(slot.key).id)"
                target="_blank"
                rel="noopener noreferrer"
                class="group flex items-start gap-3 rounded-xl border p-3 transition"
                :class="wowQualitySlotClass(getSlotItem(slot.key).quality)"
              >
                <img
                  v-if="getSlotItem(slot.key).icon"
                  :src="getSlotItem(slot.key).icon"
                  :alt="getSlotItem(slot.key).name"
                  width="40"
                  height="40"
                  loading="lazy"
                  class="mt-0.5 h-10 w-10 shrink-0 rounded-lg border border-black/50 bg-[#0b1020] object-cover shadow"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex items-start justify-between gap-2">
                    <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8f9bb8]">
                      {{ slot.label }}
                      <template v-if="getSlotItem(slot.key).subclass">
                        · {{ getSlotItem(slot.key).subclass }}
                      </template>
                    </span>
                    <ExternalLink
                      class="h-3 w-3 shrink-0 text-[#7e89a6] opacity-55 transition group-hover:text-[#ebd074] group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    class="mt-0.5 truncate text-sm font-semibold"
                    :class="wowQualityClass(getSlotItem(slot.key).quality)"
                  >
                    {{ getSlotItem(slot.key).name }}
                  </p>
                  <p
                    v-if="getSlotItem(slot.key).armor || getSlotItem(slot.key).stats?.length"
                    class="mt-0.5 truncate text-[11px] text-[#9da7c0]"
                  >
                    {{ [getSlotItem(slot.key).armor, ...(getSlotItem(slot.key).stats || [])].filter(Boolean).join(' · ') }}
                  </p>
                  <p
                    v-for="enc in getSlotItem(slot.key).enchants || []"
                    :key="enc"
                    class="mt-0.5 truncate text-[11px] font-medium text-emerald-300"
                  >
                    ✦ {{ enc }}
                  </p>
                </div>
              </a>
              <div
                v-else
                class="rounded-xl border border-dashed border-white/10 bg-[#0b1020]/35 px-3 py-2.5"
              >
                <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#69748f]">
                  {{ slot.label }}
                </span>
                <p class="mt-0.5 text-xs text-[#69748f]">Ranura vacía</p>
              </div>
            </template>
          </div>

          <!-- Columna central: Modelo 3D cuerpo completo + Estadísticas en vivo -->
          <div class="space-y-4 lg:col-span-4">
            <div
              class="relative flex min-h-[340px] flex-col items-center justify-center overflow-hidden rounded-2xl border border-[var(--border-gold)] bg-[radial-gradient(circle_at_50%_30%,rgba(212,175,55,0.16),rgba(10,15,30,0.94)_72%)] p-4"
            >
              <img
                v-if="character.main_render_url && !renderFallback"
                :src="character.main_render_url"
                :alt="`Modelo 3D de ${character.display_name}`"
                width="360"
                height="360"
                class="max-h-[340px] w-auto scale-[1.35] object-contain drop-shadow-[0_18px_28px_rgba(0,0,0,0.8)]"
                @error="renderFallback = true"
              />
              <img
                v-else-if="character.avatar_url"
                :src="character.avatar_url"
                :alt="character.display_name"
                width="160"
                height="160"
                class="h-40 w-40 rounded-2xl border-2 border-[#d4af37]/60 object-cover shadow-2xl"
              />
              <div
                v-else
                class="flex h-36 w-36 items-center justify-center rounded-2xl border border-[#d4af37]/40 bg-[#151e34] font-display text-4xl font-bold text-[#ebd074]"
              >
                {{ character.display_name.slice(0, 2).toUpperCase() }}
              </div>
            </div>

            <!-- Estadísticas en vivo de Blizzard -->
            <div v-if="character.stats" class="rounded-2xl border border-white/10 bg-[#0b1020]/80 p-4 space-y-3">
              <div class="grid grid-cols-2 gap-2.5">
                <div class="rounded-xl border border-emerald-400/25 bg-emerald-500/10 px-3 py-2">
                  <p class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-emerald-300">
                    <Heart class="h-3 w-3" aria-hidden="true" />
                    Salud
                  </p>
                  <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                    {{ character.stats.health.toLocaleString('es-AR') }}
                  </p>
                </div>

                <div class="rounded-xl border border-[#4fb2ff]/25 bg-[#4fb2ff]/10 px-3 py-2">
                  <p class="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#7bc5ff]">
                    <Zap class="h-3 w-3" aria-hidden="true" />
                    {{ character.stats.powerType }}
                  </p>
                  <p class="mt-0.5 text-lg font-bold text-[#f3ede0] tabular-nums">
                    {{ character.stats.power.toLocaleString('es-AR') }}
                  </p>
                </div>
              </div>

              <div v-if="primaryStats.length" class="grid grid-cols-3 gap-2 pt-1">
                <div
                  v-for="st in primaryStats"
                  :key="st.label"
                  class="rounded-lg border border-white/8 bg-white/[0.03] px-2.5 py-2 text-center"
                >
                  <p class="text-[10px] uppercase tracking-wider text-[#8c97b3]">{{ st.label }}</p>
                  <p class="mt-0.5 text-sm font-bold text-[#f3ede0] tabular-nums">
                    {{ st.value.toLocaleString('es-AR') }}
                  </p>
                </div>
              </div>

              <div
                v-if="secondaryStats.length"
                class="flex flex-wrap gap-1.5 border-t border-white/8 pt-2.5 text-[11px]"
              >
                <span
                  v-for="sec in secondaryStats"
                  :key="sec.label"
                  class="rounded-md border border-white/10 bg-[#0d1426] px-2 py-0.5 text-[#b7c0d8] tabular-nums"
                >
                  {{ sec.label }}: <strong class="text-[#ebd074]">{{ sec.value }}</strong>
                </span>
              </div>
            </div>

            <div
              v-else
              class="rounded-xl border border-white/8 bg-[#0b1020]/60 p-4 text-center text-xs text-[#8f9bb8]"
            >
              Las estadísticas de combate aparecerán en la próxima sincronización con Blizzard API.
            </div>
          </div>

          <!-- Columna derecha: 6 ranuras de armadura inferior & accesorios -->
          <div class="space-y-2.5 lg:col-span-4">
            <template v-for="slot in WOW_EQUIP_RIGHT_SLOTS" :key="slot.key">
              <a
                v-if="getSlotItem(slot.key)"
                :href="wowheadItemUrl(getSlotItem(slot.key).id)"
                target="_blank"
                rel="noopener noreferrer"
                class="group flex items-start gap-3 rounded-xl border p-3 transition"
                :class="wowQualitySlotClass(getSlotItem(slot.key).quality)"
              >
                <img
                  v-if="getSlotItem(slot.key).icon"
                  :src="getSlotItem(slot.key).icon"
                  :alt="getSlotItem(slot.key).name"
                  width="40"
                  height="40"
                  loading="lazy"
                  class="mt-0.5 h-10 w-10 shrink-0 rounded-lg border border-black/50 bg-[#0b1020] object-cover shadow"
                />
                <div class="min-w-0 flex-1">
                  <div class="flex items-start justify-between gap-2">
                    <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8f9bb8]">
                      {{ slot.label }}
                      <template v-if="getSlotItem(slot.key).subclass">
                        · {{ getSlotItem(slot.key).subclass }}
                      </template>
                    </span>
                    <ExternalLink
                      class="h-3 w-3 shrink-0 text-[#7e89a6] opacity-55 transition group-hover:text-[#ebd074] group-hover:opacity-100"
                      aria-hidden="true"
                    />
                  </div>
                  <p
                    class="mt-0.5 truncate text-sm font-semibold"
                    :class="wowQualityClass(getSlotItem(slot.key).quality)"
                  >
                    {{ getSlotItem(slot.key).name }}
                  </p>
                  <p
                    v-if="getSlotItem(slot.key).armor || getSlotItem(slot.key).stats?.length"
                    class="mt-0.5 truncate text-[11px] text-[#9da7c0]"
                  >
                    {{ [getSlotItem(slot.key).armor, ...(getSlotItem(slot.key).stats || [])].filter(Boolean).join(' · ') }}
                  </p>
                  <p
                    v-for="enc in getSlotItem(slot.key).enchants || []"
                    :key="enc"
                    class="mt-0.5 truncate text-[11px] font-medium text-emerald-300"
                  >
                    ✦ {{ enc }}
                  </p>
                </div>
              </a>
              <div
                v-else
                class="rounded-xl border border-dashed border-white/10 bg-[#0b1020]/35 px-3 py-2.5"
              >
                <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#69748f]">
                  {{ slot.label }}
                </span>
                <p class="mt-0.5 text-xs text-[#69748f]">Ranura vacía</p>
              </div>
            </template>
          </div>
        </div>

        <!-- Fila inferior: Armas y Reliquia -->
        <div class="mt-5 grid grid-cols-1 gap-3 border-t border-white/10 pt-5 md:grid-cols-3">
          <template v-for="slot in WOW_EQUIP_WEAPON_SLOTS" :key="slot.key">
            <a
              v-if="getSlotItem(slot.key)"
              :href="wowheadItemUrl(getSlotItem(slot.key).id)"
              target="_blank"
              rel="noopener noreferrer"
              class="group flex items-start gap-3 rounded-xl border p-3.5 transition"
              :class="wowQualitySlotClass(getSlotItem(slot.key).quality)"
            >
              <img
                v-if="getSlotItem(slot.key).icon"
                :src="getSlotItem(slot.key).icon"
                :alt="getSlotItem(slot.key).name"
                width="40"
                height="40"
                loading="lazy"
                class="mt-0.5 h-10 w-10 shrink-0 rounded-lg border border-black/50 bg-[#0b1020] object-cover shadow"
              />
              <div class="min-w-0 flex-1">
                <div class="flex items-start justify-between gap-2">
                  <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#8f9bb8]">
                    {{ slot.label }}
                    <template v-if="getSlotItem(slot.key).subclass">
                      · {{ getSlotItem(slot.key).subclass }}
                    </template>
                  </span>
                  <span class="text-[10px] font-semibold text-[#9da7c0]">
                    {{ wowQualityLabelEs(getSlotItem(slot.key).quality) }}
                  </span>
                </div>
                <p
                  class="mt-0.5 truncate text-sm font-semibold"
                  :class="wowQualityClass(getSlotItem(slot.key).quality)"
                >
                  {{ getSlotItem(slot.key).name }}
                </p>
                <p
                  v-if="getSlotItem(slot.key).weaponDamage || getSlotItem(slot.key).weaponDps || getSlotItem(slot.key).armor || getSlotItem(slot.key).stats?.length"
                  class="mt-0.5 truncate text-[11px] text-[#9da7c0]"
                >
                  {{
                    [
                      getSlotItem(slot.key).weaponDamage,
                      getSlotItem(slot.key).weaponDps,
                      getSlotItem(slot.key).armor,
                      ...(getSlotItem(slot.key).stats || []),
                    ]
                      .filter(Boolean)
                      .join(' · ')
                  }}
                </p>
                <p
                  v-for="enc in getSlotItem(slot.key).enchants || []"
                  :key="enc"
                  class="mt-0.5 truncate text-[11px] font-medium text-emerald-300"
                >
                  ✦ {{ enc }}
                </p>
              </div>
            </a>
            <div
              v-else
              class="rounded-xl border border-dashed border-white/10 bg-[#0b1020]/35 px-3.5 py-3"
            >
              <span class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#69748f]">
                {{ slot.label }}
              </span>
              <p class="mt-0.5 text-xs text-[#69748f]">Ranura vacía</p>
            </div>
          </template>
        </div>
      </section>

      <!-- =====================================================
           BLOQUE INFERIOR: PROFESIONES + GRIMORIO + CRÓNICAS
           ===================================================== -->
      <div class="mt-7 grid grid-cols-1 gap-7 lg:grid-cols-12 lg:items-start">
        <!-- Izquierda: Profesiones + Grimorio -->
        <div class="space-y-6 lg:col-span-5">
          <section class="grimorio-panel rounded-2xl p-5 sm:p-6">
            <div class="flex items-center justify-between gap-2 border-b border-[var(--border-gold)] pb-3.5">
              <div class="flex items-center gap-2">
                <Wrench class="h-4.5 w-4.5 text-[#ebd074]" aria-hidden="true" />
                <h2 class="font-display text-lg font-bold text-[#ebd074]">Profesiones Activas</h2>
              </div>
              <span class="text-[11px] text-[#9da7c0]">Clic para ver recetas</span>
            </div>

            <div v-if="!character.professions?.length" class="py-8 text-center text-xs text-[#8f9bb8]">
              Este personaje aún no tiene profesiones registradas en Blizzard API.
            </div>

            <div v-else class="mt-4 space-y-3">
              <div
                v-for="prof in character.professions"
                :key="prof.id"
                class="overflow-hidden rounded-xl border transition"
                :class="
                  expandedProfId === prof.id
                    ? 'border-[#ebd074]/55 bg-[#0c1326]'
                    : 'border-white/10 bg-[#0b1020]/70 hover:border-[#d4af37]/40'
                "
              >
                <button
                  type="button"
                  class="w-full p-3.5 text-left"
                  :aria-expanded="expandedProfId === prof.id"
                  @click="toggleProfessionRecipes(prof)"
                >
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-2.5">
                      <img
                        v-if="getProfessionIconUrl(prof.id || prof.name)"
                        :src="getProfessionIconUrl(prof.id || prof.name)"
                        alt=""
                        aria-hidden="true"
                        width="24"
                        height="24"
                        loading="lazy"
                        class="h-6 w-6 shrink-0 rounded border border-[#d4af37]/50 object-cover"
                      />
                      <div class="min-w-0">
                        <span class="block truncate text-sm font-semibold text-[#f3ede0]">
                          {{ prof.name }}
                        </span>
                        <span class="text-[11px] text-[#9da7c0]">
                          {{
                            prof.recipeCount > 0
                              ? `${prof.recipeCount} recetas aprendidas`
                              : 'Ver recetas aprendidas'
                          }}
                        </span>
                      </div>
                    </div>

                    <div class="flex shrink-0 items-center gap-2">
                      <span class="font-mono text-xs font-bold text-[#ebd074] tabular-nums">
                        {{ prof.skill }} / {{ prof.maxSkill }}
                      </span>
                      <ChevronDown
                        class="h-4 w-4 text-[#9da7c0] transition-transform duration-200"
                        :class="expandedProfId === prof.id ? 'rotate-180 text-[#ebd074]' : ''"
                        aria-hidden="true"
                      />
                    </div>
                  </div>

                  <div class="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      class="h-full rounded-full bg-gradient-to-r from-[#c89d28] via-[#ebd074] to-emerald-400"
                      :style="{ width: `${professionPercent(prof)}%` }"
                    />
                  </div>
                </button>

                <!-- Lista desplegable de recetas aprendidas del personaje -->
                <div
                  v-if="expandedProfId === prof.id"
                  class="border-t border-white/10 bg-[#080d1a]/85 px-3.5 py-3"
                >
                  <div v-if="loadingProfRecipes === prof.id" class="py-4 text-center text-xs text-[#9da7c0]">
                    Consultando recetas aprendidas en WoW Forever…
                  </div>

                  <template v-else-if="(recipesByProf[prof.id] || []).length > 0">
                    <div class="relative mb-2.5">
                      <Search
                        class="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8aa8]"
                        aria-hidden="true"
                      />
                      <input
                        v-model="recipeSearch"
                        type="search"
                        :aria-label="`Buscar recetas de ${prof.name}`"
                        :placeholder="`Buscar entre ${(recipesByProf[prof.id] || []).length} recetas de ${prof.name}…`"
                        class="grimorio-input py-1.5 pl-8 text-xs"
                      />
                    </div>

                    <ul class="max-h-72 space-y-1.5 overflow-y-auto pr-1">
                      <li
                        v-for="rec in filteredRecipesFor(prof.id)"
                        :key="rec.id"
                        class="flex items-start justify-between gap-2 rounded-lg border border-white/8 bg-[#0e1528]/90 px-2.5 py-2"
                      >
                        <div class="min-w-0">
                          <div class="flex items-center gap-1.5">
                            <a
                              v-if="rec.crafted_item_id > 0"
                              :href="wowheadItemUrl(rec.crafted_item_id)"
                              target="_blank"
                              rel="noopener noreferrer"
                              class="truncate text-xs font-semibold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                            >
                              {{ rec.name }}
                            </a>
                            <span v-else class="truncate text-xs font-semibold text-[#f3ede0]">
                              {{ rec.name }}
                            </span>
                            <ExternalLink
                              v-if="rec.crafted_item_id > 0"
                              class="h-3 w-3 shrink-0 text-[#7f8aa8]"
                              aria-hidden="true"
                            />
                          </div>
                          <p
                            v-if="rec.reagents?.length"
                            class="mt-0.5 truncate text-[10px] text-[#8f9bb8]"
                          >
                            {{ rec.reagents.map((rg) => `${rg.qty}× ${rg.name}`).join(' · ') }}
                          </p>
                        </div>

                        <RouterLink
                          :to="buildBoardRequestLink(rec, prof)"
                          class="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-1 text-[10px] font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/25"
                          :title="`Pedir ${rec.name} en el Tablón etiquetando a ${character.display_name}`"
                        >
                          <Mail class="h-3 w-3" aria-hidden="true" />
                          Pedir
                        </RouterLink>
                      </li>
                    </ul>

                    <p
                      v-if="filteredRecipesFor(prof.id).length === 0"
                      class="py-3 text-center text-xs text-[#8f9bb8]"
                    >
                      Ninguna receta coincide con «{{ recipeSearch }}».
                    </p>
                  </template>

                  <p v-else class="py-3 text-center text-xs text-[#8f9bb8]">
                    Esta profesión no reporta recetas crafteables en Blizzard API.
                  </p>

                  <div v-if="prof.guideId" class="mt-3 flex justify-end border-t border-white/8 pt-2.5">
                    <RouterLink
                      :to="`/profesiones?p=${prof.guideId}&from=${Math.min(299, prof.skill)}`"
                      class="inline-flex items-center gap-1 text-xs font-semibold text-[#ebd074] transition hover:text-[#fff1b8] hover:underline"
                    >
                      Ver guía óptima desde nivel {{ prof.skill }}
                      <ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
                    </RouterLink>
                  </div>
                </div>
              </div>
            </div>
          </section>

          <!-- Libro / Grimorio en la Biblioteca -->
          <section class="grimorio-panel-soft rounded-2xl p-5 sm:p-6">
            <div class="flex items-center gap-2 border-b border-white/10 pb-3.5">
              <BookOpen class="h-4.5 w-4.5 text-[#ebd074]" aria-hidden="true" />
              <h2 class="font-display text-lg font-bold text-[#f3ede0]">Grimorio en la Biblioteca</h2>
            </div>

            <div v-if="book" class="mt-4 space-y-3">
              <div>
                <h3 class="font-display text-base font-bold text-[#ebd074]">{{ book.book_title }}</h3>
                <p v-if="book.summary" class="mt-1.5 text-xs leading-relaxed text-[#b7c0d8]">
                  {{ book.summary }}
                </p>
              </div>

              <div v-if="book.chapters?.length" class="space-y-1.5 border-t border-white/10 pt-3">
                <p class="text-[11px] font-semibold uppercase tracking-wider text-[#7e89a6]">
                  Capítulos publicados ({{ book.chapter_count }})
                </p>
                <ol class="space-y-1 text-xs text-[#d6dced]">
                  <li v-for="(ch, idx) in book.chapters.slice(0, 5)" :key="ch.id" class="truncate">
                    <span class="font-mono text-[#ebd074]">{{ idx + 1 }}.</span> {{ ch.title }}
                  </li>
                </ol>
              </div>

              <RouterLink
                :to="`/libro/${book.id}`"
                class="btn-gold mt-2 inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs"
              >
                <BookOpen class="h-4 w-4" aria-hidden="true" />
                Abrir Grimorio completo
              </RouterLink>
            </div>

            <div v-else class="mt-4 space-y-2 text-xs text-[#8f9bb8]">
              <p>Este personaje todavía no publicó su historia en la Biblioteca de Starbomb.</p>
              <RouterLink
                to="/biblioteca"
                class="inline-flex items-center gap-1 font-semibold text-[#ebd074] hover:underline"
              >
                Explorar Biblioteca
                <ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
              </RouterLink>
            </div>
          </section>
        </div>

        <!-- Derecha: Logros de la cuenta + Historial personal de Crónicas -->
        <div class="space-y-6 lg:col-span-7">
          <!-- Sección de Logros y Proezas -->
          <section v-if="achievements" class="grimorio-panel rounded-2xl p-5 sm:p-6">
            <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-gold)] pb-3.5">
              <div class="flex items-center gap-2">
                <Trophy class="h-4.5 w-4.5 text-[#ebd074]" aria-hidden="true" />
                <div>
                  <h2 class="font-display text-lg font-bold text-[#ebd074]">
                    {{ achievements.isAccount ? 'Logros y Proezas de la Cuenta' : 'Logros del Personaje' }}
                  </h2>
                  <p class="text-[11px] text-[#9da7c0] tabular-nums">
                    {{ achievements.unlockedCount }}/{{ achievements.standardCount }} logros ·
                    <strong class="text-[#ebd074]">{{ achievements.points }} / {{ achievements.totalPointsPossible }} pts</strong>
                    <span v-if="achievements.featsCount > 0" class="text-[#ff8ed0]">
                      · ★ {{ achievements.featsCount }}
                      {{ achievements.featsCount === 1 ? 'Proeza' : 'Proezas' }}
                    </span>
                  </p>
                </div>
              </div>

              <RouterLink
                :to="achievementsLink"
                class="btn-outline-gold inline-flex items-center gap-1 rounded-full px-3.5 py-1.5 text-xs font-semibold"
              >
                Ver salón de logros
                <ArrowUpRight class="h-3.5 w-3.5" aria-hidden="true" />
              </RouterLink>
            </div>

            <!-- Barra de progreso de logros -->
            <div class="mt-3.5 space-y-1">
              <div class="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  class="h-full rounded-full bg-gradient-to-r from-[#c89d28] via-[#ebd074] to-emerald-400"
                  :style="{ width: `${achievementsPercent}%` }"
                />
              </div>
              <p v-if="!achievements.isAccount" class="text-[11px] text-[#8f9bb8]">
                Vista previa en vivo · Si es tu personaje, vinculalo en
                <RouterLink to="/miembros" class="font-semibold text-[#ebd074] hover:underline">Miembros</RouterLink>
                para sumar logros con toda tu cuenta.
              </p>
            </div>

            <!-- Medallas desbloqueadas -->
            <div v-if="achievements.unlockedList?.length" class="mt-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
              <div
                v-for="ach in achievements.unlockedList.slice(0, 8)"
                :key="ach.id"
                :title="ach.description"
                class="flex items-center gap-2.5 rounded-xl border p-2.5"
                :class="
                  ach.manual
                    ? 'border-[#e80088]/45 bg-[#e80088]/10'
                    : 'border-[#d4af37]/30 bg-[#0b1020]/80'
                "
              >
                <img
                  :src="ach.icon"
                  alt=""
                  aria-hidden="true"
                  width="34"
                  height="34"
                  loading="lazy"
                  class="h-8.5 w-8.5 shrink-0 rounded-lg border object-cover"
                  :class="ach.manual ? 'border-[#ff70c2]' : 'border-[#ebd074]/70'"
                />
                <div class="min-w-0 flex-1">
                  <p class="truncate text-xs font-bold text-[#f3ede0]">{{ ach.title }}</p>
                  <p class="truncate text-[10px] text-[#9da7c0]">{{ ach.description }}</p>
                </div>
                <span
                  v-if="!ach.manual"
                  class="shrink-0 rounded-md border border-[#d4af37]/35 bg-[#d4af37]/12 px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#ebd074] tabular-nums"
                >
                  +{{ ach.points }}
                </span>
                <span v-else class="shrink-0 text-xs text-[#ff8ed0]" title="Proeza de Fuerza">★</span>
              </div>
            </div>

            <p v-else class="mt-4 text-center text-xs text-[#8f9bb8]">
              Aún no desbloqueó logros. Al llegar a Nivel 15 o Profesión 75 ya suma sus primeras medallas.
            </p>

            <div
              v-if="achievements.unlockedList?.length > 8"
              class="mt-3 text-right text-xs"
            >
              <RouterLink :to="achievementsLink" class="font-semibold text-[#ebd074] hover:underline">
                Ver los {{ achievements.unlockedList.length }} logros desbloqueados y los pendientes →
              </RouterLink>
            </div>
          </section>

          <!-- Historial personal de Crónicas -->
          <section class="grimorio-panel rounded-2xl p-5 sm:p-6">
          <div class="flex items-center justify-between gap-2 border-b border-[var(--border-gold)] pb-3.5">
            <div class="flex items-center gap-2">
              <ScrollText class="h-4.5 w-4.5 text-[#ebd074]" aria-hidden="true" />
              <h2 class="font-display text-lg font-bold text-[#ebd074]">
                Crónicas de {{ character.display_name }}
              </h2>
            </div>
            <RouterLink
              to="/cronicas"
              class="text-xs font-semibold text-[#9da7c0] transition hover:text-[#ebd074]"
            >
              Ver todas →
            </RouterLink>
          </div>

          <div v-if="chronicles.length === 0" class="py-12 text-center">
            <Sparkles class="mx-auto h-7 w-7 text-[#d4af37]/50" aria-hidden="true" />
            <p class="mt-2 text-sm text-[#9da7c0]">
              Aún no hay hitos registrados para este personaje. Se publican automáticamente cada vez que sube de nivel, profesiones o mejora su equipo.
            </p>
          </div>

          <ol v-else class="mt-4 space-y-3.5">
            <li
              v-for="log in chronicles"
              :key="log.id"
              class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-4"
            >
              <div class="flex flex-wrap items-center justify-between gap-2">
                <span
                  class="rounded-full border px-2.5 py-0.5 text-[11px] font-semibold"
                  :class="categoryMeta(log.category).cls"
                >
                  {{ categoryMeta(log.category).label }}
                </span>
                <time class="text-[11px] text-[#7e89a6]" :datetime="log.posted_at">
                  {{ formatRelativeDate(log.posted_at) }}
                </time>
              </div>

              <div class="mt-2.5 space-y-2 text-sm leading-relaxed text-[#d9dff0]">
                <template v-for="(block, bIdx) in parseChronicleBlocks(log.content)" :key="bIdx">
                  <div v-if="block.label" class="space-y-1.5">
                    <p class="text-[10px] font-semibold uppercase tracking-[0.14em] text-[#ebd074]">
                      {{ block.label }}
                    </p>
                    <div v-if="block.professions.length" class="flex flex-wrap gap-1.5">
                      <RouterLink
                        v-for="prof in block.professions"
                        :key="prof.text"
                        :to="prof.guideId ? `/profesiones?p=${prof.guideId}&from=${prof.currentSkill}` : '/profesiones'"
                        class="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#11192e] px-2.5 py-1 text-xs font-medium text-[#e6e0d2] transition hover:border-[#ebd074]/60 hover:text-[#ebd074]"
                      >
                        <img
                          v-if="prof.icon"
                          :src="prof.icon"
                          :alt="prof.name"
                          width="16"
                          height="16"
                          loading="lazy"
                          class="h-4 w-4 shrink-0 rounded-sm border border-[#d4af37]/40 object-cover"
                        />
                        <span>{{ prof.text }}</span>
                      </RouterLink>
                    </div>
                    <div v-else-if="block.hasItems" class="flex flex-wrap items-center gap-1.5 text-xs">
                      <template v-for="(seg, sIdx) in block.segments" :key="sIdx">
                        <a
                          v-if="seg.type === 'item'"
                          :href="seg.url"
                          target="_blank"
                          rel="noopener noreferrer"
                          class="inline-flex items-center rounded-md border px-2 py-0.5 font-semibold transition"
                          :class="wowQualityPillClass(seg.quality)"
                        >
                          [{{ seg.name }}]
                        </a>
                        <span v-else-if="seg.text.trim()" class="text-[#9da7c0]">{{ seg.text }}</span>
                      </template>
                    </div>
                    <p v-else class="text-xs text-[#c3cbe0]">
                      <template v-for="(seg, sIdx) in block.segments" :key="sIdx">{{ seg.text }}</template>
                    </p>
                  </div>

                  <div v-else-if="block.professions.length" class="flex flex-wrap gap-1.5">
                    <RouterLink
                      v-for="prof in block.professions"
                      :key="prof.text"
                      :to="prof.guideId ? `/profesiones?p=${prof.guideId}&from=${prof.currentSkill}` : '/profesiones'"
                      class="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#11192e] px-2.5 py-1 text-xs font-medium text-[#e6e0d2] transition hover:border-[#ebd074]/60 hover:text-[#ebd074]"
                    >
                      <img
                        v-if="prof.icon"
                        :src="prof.icon"
                        :alt="prof.name"
                        width="16"
                        height="16"
                        loading="lazy"
                        class="h-4 w-4 shrink-0 rounded-sm border border-[#d4af37]/40 object-cover"
                      />
                      <span>{{ prof.text }}</span>
                    </RouterLink>
                  </div>

                  <p v-else class="text-sm text-[#e6e0d2]">
                    <template v-for="(seg, sIdx) in block.segments" :key="sIdx">
                      <a
                        v-if="seg.type === 'item'"
                        :href="seg.url"
                        target="_blank"
                        rel="noopener noreferrer"
                        class="mx-0.5 inline-flex items-center rounded-md border px-1.5 py-0.5 text-xs font-semibold transition"
                        :class="wowQualityPillClass(seg.quality)"
                      >
                        [{{ seg.name }}]
                      </a>
                      <span v-else>{{ seg.text }}</span>
                    </template>
                  </p>
                </template>
              </div>
            </li>
          </ol>
          </section>
        </div>
      </div>
      </template>
    </template>
  </div>
</template>
