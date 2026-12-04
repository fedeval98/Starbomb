<script setup>
import { computed } from 'vue'
import {
  ArrowUpRight,
  BookOpen,
  Heart,
  Link2,
  Swords,
  Trophy,
  Unlink,
  Wrench,
  Zap,
} from 'lucide-vue-next'
import {
  characterSheetPath,
  getProfessionIconUrl,
  wowClassColorClass,
  wowQualityClass,
  wowQualitySlotClass,
  wowheadItemUrl,
} from '@/lib/wowhead'
import WowRoleBadge from '@/components/WowRoleBadge.vue'

const props = defineProps({
  row: { type: Object, required: true },
  isMember: { type: Boolean, default: false },
  isAdmin: { type: Boolean, default: false },
  currentUserId: { type: String, default: '' },
  membersList: { type: Array, default: () => [] },
  busyKey: { type: String, default: '' },
  assignTarget: { type: String, default: '' },
})

const emit = defineEmits(['claim', 'unlink', 'update:assignTarget'])

const LEFT_MINI_SLOTS = [
  { key: 'HEAD', abbr: 'CAB', label: 'Cabeza' },
  { key: 'NECK', abbr: 'CUE', label: 'Cuello' },
  { key: 'SHOULDER', abbr: 'HOM', label: 'Hombros' },
  { key: 'BACK', abbr: 'ESP', label: 'Espalda' },
  { key: 'CHEST', abbr: 'PEC', label: 'Pecho' },
  { key: 'WRIST', abbr: 'MUÑ', label: 'Muñecas' },
  { key: 'HANDS', abbr: 'MAN', label: 'Manos' },
  { key: 'WAIST', abbr: 'CIN', label: 'Cintura' },
]

const RIGHT_MINI_SLOTS = [
  { key: 'LEGS', abbr: 'PIE', label: 'Piernas' },
  { key: 'FEET', abbr: 'BOT', label: 'Pies' },
  { key: 'FINGER_1', abbr: 'AN1', label: 'Dedo 1' },
  { key: 'FINGER_2', abbr: 'AN2', label: 'Dedo 2' },
  { key: 'TRINKET_1', abbr: 'AB1', label: 'Abalorio 1' },
  { key: 'TRINKET_2', abbr: 'AB2', label: 'Abalorio 2' },
]

const WEAPON_MINI_SLOTS = [
  { key: 'MAIN_HAND', abbr: 'ARMA', label: 'Mano principal' },
  { key: 'OFF_HAND', abbr: 'SEC', label: 'Mano secundaria' },
  { key: 'RANGED', abbr: 'DIST', label: 'A distancia / Reliquia' },
]

function slotItem(slotKey) {
  return props.row.equipment?.[slotKey] || null
}

function qualityBorderClass(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY') return 'border-[#ff9c38] shadow-[0_0_10px_-2px_rgba(255,156,56,0.75)]'
  if (q === 'EPIC') return 'border-[#c984ff] shadow-[0_0_10px_-2px_rgba(201,132,255,0.7)]'
  if (q === 'RARE') return 'border-[#4fb2ff] shadow-[0_0_10px_-2px_rgba(79,178,255,0.65)]'
  if (q === 'UNCOMMON') return 'border-[#4ade80] shadow-[0_0_8px_-2px_rgba(74,222,128,0.55)]'
  if (q === 'POOR') return 'border-slate-500/70'
  return 'border-[#d4af37]/80'
}

function qualityDotClass(quality) {
  const q = String(quality || '').toUpperCase()
  if (q === 'LEGENDARY') return 'bg-[#ff9c38]'
  if (q === 'EPIC') return 'bg-[#c984ff]'
  if (q === 'RARE') return 'bg-[#4fb2ff]'
  if (q === 'UNCOMMON') return 'bg-[#4ade80]'
  if (q === 'POOR') return 'bg-slate-400'
  return 'bg-[#ebd074]'
}

function guildRankLabel(rank) {
  if (rank === 0) return 'Maestro'
  if (rank === 1) return 'Oficial'
  if (rank === 2) return 'Veterano'
  return ''
}

function professionPercent(prof) {
  const max = Math.max(1, Number(prof.maxSkill || 300))
  return Math.min(100, Math.round((Number(prof.skill || 0) / max) * 100))
}

const statChips = computed(() => {
  const s = props.row.stats
  if (!s) return []
  return [
    { abbr: 'FUE', title: 'Fuerza', val: s.strength },
    { abbr: 'AGI', title: 'Agilidad', val: s.agility },
    { abbr: 'INT', title: 'Intelecto', val: s.intellect },
    { abbr: 'AGU', title: 'Aguante', val: s.stamina },
    { abbr: 'ESP', title: 'Espíritu', val: s.spirit },
    { abbr: 'ARM', title: 'Armadura', val: s.armor },
  ].filter((c) => Number(c.val || 0) > 0)
})

const canUnlink = computed(
  () =>
    props.row.claimed &&
    props.row.canUnlink &&
    (props.isAdmin || (props.currentUserId && props.row.ownerId === props.currentUserId)),
)
</script>

<template>
  <article
    class="grimorio-panel flex flex-col justify-between rounded-2xl p-4 sm:p-5 transition"
    :class="row.isOwn ? 'ring-1 ring-[#ebd074]/55 shadow-[0_0_28px_-12px_rgba(235,208,116,0.45)]' : ''"
  >
    <div class="space-y-4">
      <!-- Encabezado de la Tarjeta -->
      <div class="flex items-start justify-between gap-2 border-b border-white/10 pb-3">
        <div class="flex min-w-0 items-start gap-2.5">
          <WowRoleBadge
            :role="row.role"
            :spec-name="row.spec_name"
            :points-split="row.points_split"
            size="md"
            class="mt-0.5"
          />
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-1.5">
              <h3 class="truncate font-display text-base font-bold text-[#f3ede0]">
                <RouterLink
                  :to="characterSheetPath(row.name_key)"
                  class="transition hover:text-[#ebd074] hover:underline"
                >
                  {{ row.name }}
                </RouterLink>
              </h3>
              <span v-if="row.isOwn" class="badge-spark rounded-full px-2 py-0.5 text-[10px] font-semibold">
                Tu PJ
              </span>
              <span
                v-if="guildRankLabel(row.guild_rank)"
                class="rounded-full border border-[#d4af37]/35 bg-[#d4af37]/12 px-2 py-0.5 text-[10px] font-semibold text-[#ebd074]"
              >
                {{ guildRankLabel(row.guild_rank) }}
              </span>
            </div>

            <p class="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs text-[#9da7c0]">
              <span v-if="row.class_name" class="font-semibold" :class="wowClassColorClass(row.class_name)">
                {{ row.class_name }}<template v-if="row.spec_name"> · {{ row.spec_name }}</template>
              </span>
              <span v-if="row.class_name && row.race" class="text-[#69748f]">·</span>
              <span v-if="row.race">{{ row.race }}</span>
              <span v-if="row.ownerName" class="text-[11px] text-[#7e89a6]">
                · {{ row.ownerName }}
              </span>
            </p>
          </div>
        </div>

        <span
          v-if="row.level > 0"
          class="shrink-0 whitespace-nowrap rounded-lg border border-[#ebd074]/45 bg-[#d4af37]/15 px-2 py-0.5 font-mono text-xs font-bold text-[#ebd074] tabular-nums"
        >
          Nv. {{ row.level }}
        </span>
      </div>

      <!-- MINI-ARMERÍA: Equipo con íconos reales alrededor de la cara del PJ -->
      <div class="rounded-xl border border-white/10 bg-[#090e1d]/85 p-2.5 sm:p-3">
        <div class="grid grid-cols-[62px_minmax(0,1fr)_62px] items-center gap-2 sm:grid-cols-[76px_minmax(0,1fr)_76px] sm:gap-2.5">
          <!-- Columna izquierda: 8 ranuras (2x4) -->
          <div class="grid grid-cols-2 gap-1 sm:gap-1.5">
            <template v-for="slot in LEFT_MINI_SLOTS" :key="slot.key">
              <a
                v-if="slotItem(slot.key)"
                :href="wowheadItemUrl(slotItem(slot.key).id)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`${slot.label}: ${slotItem(slot.key).name}`"
                class="relative flex h-[28px] w-[28px] items-center justify-center overflow-hidden rounded-md border-2 bg-[#0b1020] transition hover:scale-110 hover:z-10 sm:h-[34px] sm:w-[34px]"
                :class="qualityBorderClass(slotItem(slot.key).quality)"
              >
                <img
                  v-if="slotItem(slot.key).icon"
                  :src="slotItem(slot.key).icon"
                  :alt="slotItem(slot.key).name"
                  width="34"
                  height="34"
                  loading="lazy"
                  class="h-full w-full object-cover"
                />
                <span
                  v-else
                  class="text-[8px] font-bold tracking-tight sm:text-[9px]"
                  :class="wowQualityClass(slotItem(slot.key).quality)"
                >
                  {{ slot.abbr }}
                </span>
              </a>
              <div
                v-else
                :title="`${slot.label}: vacía`"
                class="flex h-[28px] w-[28px] items-center justify-center rounded-md border border-dashed border-white/10 bg-white/[0.02] text-[8px] font-medium text-[#4e5973] sm:h-[34px] sm:w-[34px]"
              >
                {{ slot.abbr }}
              </div>
            </template>
          </div>

          <!-- Centro: Cara 3D del Personaje -->
          <div class="flex flex-col items-center justify-center">
            <RouterLink
              :to="characterSheetPath(row.name_key)"
              class="group relative block aspect-square w-full max-w-[118px] overflow-hidden rounded-xl border-2 border-[#d4af37]/65 bg-[#0a0f1e] shadow-lg transition hover:border-[#ebd074] sm:max-w-[142px]"
              :title="`Abrir Armería completa de ${row.name}`"
            >
              <img
                v-if="row.avatar_url"
                :src="row.avatar_url"
                :alt="row.name"
                width="142"
                height="142"
                loading="lazy"
                class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
              />
              <div
                v-else
                class="flex h-full w-full items-center justify-center bg-[#182238] font-display text-2xl font-bold text-[#ebd074]"
              >
                {{ row.name.slice(0, 2).toUpperCase() }}
              </div>
              <span
                v-if="row.equipment_summary?.total > 0"
                class="absolute right-1 bottom-1 rounded bg-black/75 px-1.5 py-0.5 font-mono text-[9px] font-semibold text-[#ebd074] tabular-nums backdrop-blur-xs"
              >
                {{ row.equipment_summary.total }}/17
              </span>
            </RouterLink>
          </div>

          <!-- Columna derecha: 6 ranuras (2x3) + contador de rarezas en la 4ta fila -->
          <div class="grid grid-cols-2 gap-1 sm:gap-1.5">
            <template v-for="slot in RIGHT_MINI_SLOTS" :key="slot.key">
              <a
                v-if="slotItem(slot.key)"
                :href="wowheadItemUrl(slotItem(slot.key).id)"
                target="_blank"
                rel="noopener noreferrer"
                :aria-label="`${slot.label}: ${slotItem(slot.key).name}`"
                class="relative flex h-[28px] w-[28px] items-center justify-center overflow-hidden rounded-md border-2 bg-[#0b1020] transition hover:scale-110 hover:z-10 sm:h-[34px] sm:w-[34px]"
                :class="qualityBorderClass(slotItem(slot.key).quality)"
              >
                <img
                  v-if="slotItem(slot.key).icon"
                  :src="slotItem(slot.key).icon"
                  :alt="slotItem(slot.key).name"
                  width="34"
                  height="34"
                  loading="lazy"
                  class="h-full w-full object-cover"
                />
                <span
                  v-else
                  class="text-[8px] font-bold tracking-tight sm:text-[9px]"
                  :class="wowQualityClass(slotItem(slot.key).quality)"
                >
                  {{ slot.abbr }}
                </span>
              </a>
              <div
                v-else
                :title="`${slot.label}: vacía`"
                class="flex h-[28px] w-[28px] items-center justify-center rounded-md border border-dashed border-white/10 bg-white/[0.02] text-[8px] font-medium text-[#4e5973] sm:h-[34px] sm:w-[34px]"
              >
                {{ slot.abbr }}
              </div>
            </template>

            <!-- 4ta fila derecha: mini indicadores de calidad -->
            <div
              class="col-span-2 flex h-[28px] items-center justify-center gap-1 rounded-md border border-white/8 bg-[#0b1020]/90 px-1 text-[9px] font-semibold tabular-nums sm:h-[34px]"
              title="Resumen de rarezas equipadas"
            >
              <span v-if="row.equipment_summary?.epic > 0" class="text-[#d39bff]">
                {{ row.equipment_summary.epic }}E
              </span>
              <span v-if="row.equipment_summary?.rare > 0" class="text-[#66beff]">
                {{ row.equipment_summary.rare }}R
              </span>
              <span v-if="row.equipment_summary?.uncommon > 0" class="text-[#67e896]">
                {{ row.equipment_summary.uncommon }}V
              </span>
              <span
                v-if="
                  !(row.equipment_summary?.epic > 0) &&
                  !(row.equipment_summary?.rare > 0) &&
                  !(row.equipment_summary?.uncommon > 0)
                "
                class="text-[#69748f]"
              >
                —
              </span>
            </div>
          </div>
        </div>

        <!-- Fila inferior de la Mini-Armería: Armas y A distancia con íconos reales -->
        <div class="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-white/8 pt-2.5">
          <template v-for="slot in WEAPON_MINI_SLOTS" :key="slot.key">
            <a
              v-if="slotItem(slot.key)"
              :href="wowheadItemUrl(slotItem(slot.key).id)"
              target="_blank"
              rel="noopener noreferrer"
              :aria-label="`${slot.label}: ${slotItem(slot.key).name}`"
              class="flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[10px] font-semibold transition"
              :class="[wowQualitySlotClass(slotItem(slot.key).quality), wowQualityClass(slotItem(slot.key).quality)]"
            >
              <img
                v-if="slotItem(slot.key).icon"
                :src="slotItem(slot.key).icon"
                :alt="slotItem(slot.key).name"
                width="18"
                height="18"
                loading="lazy"
                class="h-4.5 w-4.5 shrink-0 rounded-sm border border-black/50 object-cover"
              />
              <span
                v-else
                class="h-1.5 w-1.5 shrink-0 rounded-full"
                :class="qualityDotClass(slotItem(slot.key).quality)"
                aria-hidden="true"
              />
              <span class="truncate">{{ slotItem(slot.key).name }}</span>
            </a>
            <div
              v-else
              class="flex items-center justify-center rounded-md border border-dashed border-white/10 bg-white/[0.02] px-1.5 py-1 text-[9px] text-[#535e78]"
            >
              {{ slot.abbr }}
            </div>
          </template>
        </div>
      </div>

      <!-- STATS (Arriba de las profesiones) -->
      <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-3">
        <template v-if="row.stats && statChips.length">
          <div class="mb-2 flex items-center justify-between gap-2 text-[11px] tabular-nums">
            <span class="inline-flex items-center gap-1 font-semibold text-emerald-300">
              <Heart class="h-3 w-3" aria-hidden="true" />
              {{ row.stats.health.toLocaleString('es-AR') }}
            </span>
            <span class="inline-flex items-center gap-1 font-semibold text-[#7bc5ff]">
              <Zap class="h-3 w-3" aria-hidden="true" />
              {{ row.stats.power.toLocaleString('es-AR') }} {{ row.stats.powerType }}
            </span>
          </div>

          <div class="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
            <div
              v-for="st in statChips"
              :key="st.abbr"
              :title="st.title"
              class="rounded-md border border-white/8 bg-white/[0.03] px-1 py-1 text-center"
            >
              <p class="text-[9px] font-semibold uppercase tracking-wider text-[#7e89a6]">
                {{ st.abbr }}
              </p>
              <p class="text-xs font-bold text-[#f3ede0] tabular-nums">
                {{ st.val.toLocaleString('es-AR') }}
              </p>
            </div>
          </div>
        </template>

        <div v-else class="flex items-center justify-between gap-2 text-[11px] text-[#7e89a6]">
          <span>Estadísticas pendientes de sincronizar</span>
          <RouterLink
            :to="characterSheetPath(row.name_key)"
            class="font-semibold text-[#ebd074] hover:underline"
          >
            Cargar →
          </RouterLink>
        </div>
      </div>

      <!-- PROFESIONES (Debajo de las stats) -->
      <div class="rounded-xl border border-white/8 bg-[#0b1020]/60 p-3">
        <div v-if="row.professions?.length" class="space-y-2">
          <div v-for="prof in row.professions.slice(0, 4)" :key="prof.id" class="space-y-1">
            <div class="flex items-center justify-between gap-2 text-xs">
              <RouterLink
                v-if="prof.guideId"
                :to="`/profesiones?p=${prof.guideId}&from=${Math.min(299, prof.skill)}`"
                class="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[#e6e0d2] transition hover:text-[#ebd074]"
                :title="`Abrir calculadora de ${prof.name} desde nivel ${prof.skill}`"
              >
                <img
                  v-if="getProfessionIconUrl(prof.id || prof.name)"
                  :src="getProfessionIconUrl(prof.id || prof.name)"
                  alt=""
                  aria-hidden="true"
                  width="16"
                  height="16"
                  loading="lazy"
                  class="h-4 w-4 shrink-0 rounded-sm border border-[#d4af37]/45 object-cover"
                />
                <Wrench v-else class="h-3 w-3 shrink-0 text-[#d4af37]" aria-hidden="true" />
                <span class="truncate">{{ prof.name }}</span>
                <ArrowUpRight class="h-3 w-3 shrink-0 text-[#7f8aa8]" aria-hidden="true" />
              </RouterLink>
              <span v-else class="inline-flex min-w-0 items-center gap-1.5 font-semibold text-[#e6e0d2]">
                <img
                  v-if="getProfessionIconUrl(prof.id || prof.name)"
                  :src="getProfessionIconUrl(prof.id || prof.name)"
                  alt=""
                  aria-hidden="true"
                  width="16"
                  height="16"
                  loading="lazy"
                  class="h-4 w-4 shrink-0 rounded-sm border border-[#d4af37]/45 object-cover"
                />
                <span class="truncate">{{ prof.name }}</span>
              </span>

              <span class="shrink-0 font-mono text-[11px] text-[#ebd074] tabular-nums">
                {{ prof.skill }}/{{ prof.maxSkill }}
              </span>
            </div>

            <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
              <div
                class="h-full rounded-full bg-gradient-to-r from-[#c89d28] via-[#ebd074] to-emerald-400"
                :style="{ width: `${professionPercent(prof)}%` }"
              />
            </div>
          </div>
        </div>
        <p v-else class="text-center text-[11px] text-[#69748f]">Sin profesiones registradas</p>
      </div>
    </div>

    <!-- Pie de acciones -->
    <div class="mt-4 space-y-2 border-t border-white/10 pt-3">
      <div class="flex flex-wrap items-center gap-2">
        <RouterLink
          :to="characterSheetPath(row.name_key)"
          class="btn-outline-gold inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
        >
          <Swords class="h-3.5 w-3.5" aria-hidden="true" />
          Ver Armería
        </RouterLink>

        <RouterLink
          v-if="row.ownerId"
          :to="`/logros?miembro=${encodeURIComponent(row.ownerId)}`"
          class="inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/35 bg-[#d4af37]/10 px-2.5 py-1.5 font-mono text-xs font-semibold text-[#ebd074] tabular-nums transition hover:border-[#ebd074] hover:bg-[#d4af37]/20"
          title="Ver logros y proezas de la cuenta"
        >
          <Trophy class="h-3.5 w-3.5" aria-hidden="true" />
          {{ row.achievementPoints || 0 }}
        </RouterLink>

        <RouterLink
          v-if="row.book"
          :to="`/libro/${row.book.id}`"
          class="inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/12 px-3 py-1.5 text-xs font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/20"
        >
          <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
          Libro
        </RouterLink>

        <RouterLink
          v-else-if="isAdmin"
          :to="`/mi-cuenta?tab=libro&pj=${encodeURIComponent(row.name_key)}`"
          :aria-label="`Crear libro para ${row.name}`"
          class="inline-flex items-center gap-1 rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/12 px-3 py-1.5 text-xs font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/20"
          title="Crear y asignar un Grimorio para este personaje"
        >
          <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
          + Libro
        </RouterLink>

        <button
          v-if="canUnlink"
          type="button"
          :disabled="busyKey === row.name_key"
          class="rounded-xl border border-white/10 p-1.5 text-[#8d98b5] transition hover:border-rose-400/50 hover:text-rose-300"
          title="Desvincular personaje de este perfil"
          aria-label="Desvincular personaje"
          @click="emit('unlink', row)"
        >
          <Unlink class="h-3.5 w-3.5" aria-hidden="true" />
        </button>
      </div>

      <!-- Vincular a mi cuenta / Asignar admin (si no está vinculado) -->
      <template v-if="!row.claimed && row.rawTracked && isMember">
        <button
          type="button"
          :disabled="busyKey === row.name_key"
          class="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-white/12 bg-[#0b1020] px-3 py-1.5 text-[11px] font-semibold text-[#c3cbe0] transition hover:border-[#ebd074]/50 hover:text-[#ebd074] disabled:opacity-50"
          @click="emit('claim', row.rawTracked, '')"
        >
          <Link2 class="h-3 w-3" aria-hidden="true" />
          {{ busyKey === row.name_key ? 'Vinculando…' : 'Es mi personaje (vincular)' }}
        </button>

        <div v-if="isAdmin && membersList.length > 0" class="flex gap-1.5">
          <select
            :value="assignTarget"
            aria-label="Asignar personaje a miembro"
            class="grimorio-input py-1 text-xs"
            @change="emit('update:assignTarget', $event.target.value)"
          >
            <option value="">Asignar a miembro…</option>
            <option v-for="m in membersList" :key="m.id" :value="m.id">
              {{ m.display_name }}
            </option>
          </select>
          <button
            type="button"
            :disabled="!assignTarget || busyKey === row.name_key"
            class="btn-gold shrink-0 rounded-lg px-2.5 py-1 text-xs disabled:opacity-50"
            @click="emit('claim', row.rawTracked, assignTarget)"
          >
            Asignar
          </button>
        </div>
      </template>
    </div>
  </article>
</template>
