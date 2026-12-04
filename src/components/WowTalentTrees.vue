<script setup>
import { ref, computed, onMounted } from 'vue'
import { ExternalLink, Sparkles } from 'lucide-vue-next'
import { wowheadSpellUrl } from '@/lib/wowhead'
import WowRoleBadge from '@/components/WowRoleBadge.vue'

const props = defineProps({
  className: { type: String, default: '' },
  characterLevel: { type: Number, default: 0 },
  characterRole: { type: String, default: '' },
  talents: { type: Object, default: null },
})

const catalog = ref(null)
const catalogLoading = ref(true)
const selectedSpecIndex = ref(0)
const hoveredNode = ref(null) // { treeIdx, node }
const pinnedNode = ref(null) // para vista móvil al tocar un talento

onMounted(async () => {
  try {
    const mod = await import('@/lib/talentTrees.json')
    catalog.value = mod.default || mod
  } catch (err) {
    console.error('Error cargando árboles de talentos:', err)
    catalog.value = {}
  } finally {
    catalogLoading.value = false
  }
})

function norm(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function iconUrl(iconId) {
  const id = Number(iconId || 0)
  if (!id) return ''
  return `/api/wow-img/icons/56/${id}.jpg`
}

const talentGroups = computed(() => props.talents?.groups || [])

const activeGroup = computed(() => {
  const groups = talentGroups.value
  if (!groups.length) return null
  return groups[selectedSpecIndex.value] || groups.find((g) => g.isActive) || groups[0]
})

const classCatalog = computed(() => {
  if (!catalog.value) return null
  const key = norm(props.className)
  if (catalog.value[key]) return catalog.value[key]
  // Fallback por coincidencia parcial
  const entry = Object.entries(catalog.value).find(([k]) => key.includes(k) || k.includes(key))
  return entry ? entry[1] : null
})

// Tema visual por rama para recrear la atmósfera clásica de cada árbol de WoW
function treeThemeStyle(specName) {
  const n = norm(specName)
  if (n.includes('sagrado') || n.includes('disciplina'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(250, 204, 21, 0.16), transparent 68%)', accent: '#facc15' }
  if (n.includes('proteccion'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(59, 130, 246, 0.18), transparent 68%)', accent: '#60a5fa' }
  if (n.includes('reprension') || n.includes('fuego') || n.includes('destruccion') || n.includes('furia'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(239, 68, 68, 0.18), transparent 68%)', accent: '#f87171' }
  if (n.includes('escarcha') || n.includes('recuperacion') || n.includes('restauracion'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(56, 189, 248, 0.18), transparent 68%)', accent: '#38bdf8' }
  if (n.includes('arcano') || n.includes('sombri') || n.includes('afliccion') || n.includes('demonologia') || n.includes('sutileza'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(168, 85, 247, 0.18), transparent 68%)', accent: '#c084fc' }
  if (n.includes('asesinato') || n.includes('supervivencia') || n.includes('equilibrio') || n.includes('bestias') || n.includes('punteria'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(34, 197, 94, 0.16), transparent 68%)', accent: '#4ade80' }
  if (n.includes('feral') || n.includes('combate') || n.includes('armas') || n.includes('mejora'))
    return { glow: 'radial-gradient(circle at 50% 18%, rgba(245, 158, 11, 0.16), transparent 68%)', accent: '#fbbf24' }
  return { glow: 'radial-gradient(circle at 50% 18%, rgba(212, 175, 55, 0.15), transparent 68%)', accent: '#ebd074' }
}

// Combinar los 3 árboles estáticos de la clase con los puntos reales gastados por el personaje
const enrichedTrees = computed(() => {
  const staticTrees = classCatalog.value?.trees || []
  const charTrees = activeGroup.value?.trees || []

  // Construir mapas de búsqueda de talentos aprendidos por el personaje
  const byTalentId = new Map()
  const bySpellId = new Map()
  const byName = new Map()
  const spentByTreeId = new Map()
  const spentByTreeName = new Map()

  for (const ct of charTrees) {
    if (ct.id) spentByTreeId.set(Number(ct.id), Number(ct.spentPoints || 0))
    if (ct.name) spentByTreeName.set(norm(ct.name), Number(ct.spentPoints || 0))
    for (const t of ct.talents || []) {
      if (t.id) byTalentId.set(Number(t.id), t)
      if (t.spellId) bySpellId.set(Number(t.spellId), t)
      if (t.name) byName.set(`${norm(ct.name)}:${norm(t.name)}`, t)
    }
  }

  return staticTrees.map((st) => {
    const nodeById = new Map()
    const enrichedNodes = (st.nodes || []).map((node) => {
      const learned =
        byTalentId.get(Number(node.talentId)) ||
        bySpellId.get(Number(node.spellId)) ||
        byName.get(`${norm(st.name)}:${norm(node.name)}`) ||
        null

      const spent = learned ? Number(learned.rank || 0) : 0
      const maxRank = Math.max(Number(node.maxRank || 1), spent)
      const isMaxed = spent > 0 && spent >= maxRank
      const isPartial = spent > 0 && spent < maxRank

      const currentDesc =
        (spent > 0 && learned?.description) ||
        (spent > 0 && node.ranks?.[spent - 1]) ||
        node.ranks?.[0] ||
        ''
      const nextDesc =
        spent > 0 && spent < maxRank && node.ranks?.[spent] ? node.ranks[spent] : ''

      const out = {
        ...node,
        spent,
        maxRank,
        isMaxed,
        isPartial,
        currentDesc,
        nextDesc,
        liveCastTime: learned?.castTime || node.castTime || '',
        livePowerCost: learned?.powerCost || node.powerCost || '',
        liveCooldown: learned?.cooldown || node.cooldown || '',
      }
      nodeById.set(node.id, out)
      return out
    })

    const computedSpent = enrichedNodes.reduce((sum, n) => sum + n.spent, 0)
    const spentPoints =
      computedSpent > 0
        ? computedSpent
        : (spentByTreeId.get(Number(st.id)) ?? spentByTreeName.get(norm(st.name)) ?? 0)

    // Construir flechas SVG de prerrequisito en coordenadas viewBox (400 x maxRow*100)
    const arrows = []
    for (const parent of enrichedNodes) {
      for (const childId of parent.unlocks || []) {
        const child = nodeById.get(childId)
        if (!child) continue
        const x1 = (parent.col - 0.5) * 100
        const y1 = (parent.row - 0.5) * 100
        const x2 = (child.col - 0.5) * 100
        const y2 = (child.row - 0.5) * 100
        const active = parent.spent > 0

        let d
        let headPoints
        if (parent.col === child.col && child.row > parent.row) {
          // Flecha vertical hacia abajo
          const startY = y1 + 36
          const endY = y2 - 38
          d = `M ${x1} ${startY} L ${x2} ${endY}`
          headPoints = `${x2 - 8},${endY - 4} ${x2 + 8},${endY - 4} ${x2},${endY + 7}`
        } else if (parent.row === child.row && child.col !== parent.col) {
          // Flecha horizontal
          const dir = child.col > parent.col ? 1 : -1
          const startX = x1 + dir * 36
          const endX = x2 - dir * 38
          d = `M ${startX} ${y1} L ${endX} ${y2}`
          headPoints =
            dir > 0
              ? `${endX - 4},${y2 - 8} ${endX - 4},${y2 + 8} ${endX + 7},${y2}`
              : `${endX + 4},${y2 - 8} ${endX + 4},${y2 + 8} ${endX - 7},${y2}`
        } else {
          // Flecha en L (horizontal desde el padre y luego baja hacia el hijo)
          const dir = child.col > parent.col ? 1 : -1
          const startX = x1 + dir * 36
          const endY = y2 - 38
          d = `M ${startX} ${y1} L ${x2} ${y1} L ${x2} ${endY}`
          headPoints = `${x2 - 8},${endY - 4} ${x2 + 8},${endY - 4} ${x2},${endY + 7}`
        }

        arrows.push({
          key: `${parent.id}-${child.id}`,
          d,
          headPoints,
          active,
        })
      }
    }

    return {
      ...st,
      spentPoints,
      theme: treeThemeStyle(st.name),
      nodes: enrichedNodes,
      arrows,
    }
  })
})

const displaySplit = computed(() => {
  if (enrichedTrees.value.length > 0) {
    return enrichedTrees.value.map((t) => t.spentPoints).join(' / ')
  }
  return props.talents?.pointsSplit || '0 / 0 / 0'
})

const totalSpentPoints = computed(() =>
  enrichedTrees.value.reduce((sum, t) => sum + t.spentPoints, 0) ||
  Number(activeGroup.value?.totalPoints || 0),
)

const primarySpecName = computed(() => {
  if (activeGroup.value?.primarySpec) return activeGroup.value.primarySpec
  const top = [...enrichedTrees.value].sort((a, b) => b.spentPoints - a.spentPoints)[0]
  return top && top.spentPoints > 0 ? top.name : ''
})

function tooltipPositionClass(node) {
  const horizontal =
    node.col === 1
      ? 'left-0'
      : node.col === 4
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2'
  const vertical = node.row <= 2 ? 'top-full mt-2' : 'bottom-full mb-2'
  return `${horizontal} ${vertical}`
}

function handleNodeEnter(treeIdx, node) {
  hoveredNode.value = { treeIdx, node }
}

function handleNodeLeave() {
  hoveredNode.value = null
}

function handleNodeTap(node) {
  pinnedNode.value = pinnedNode.value?.id === node.id ? null : node
}
</script>

<template>
  <section class="grimorio-panel mt-6 rounded-2xl p-4 sm:p-6">
    <!-- Cabecera estilo panel de Talentos de WoW -->
    <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-gold)] pb-4">
      <div class="flex items-center gap-2.5">
        <Sparkles class="h-5 w-5 text-[#ebd074]" aria-hidden="true" />
        <div>
          <h2 class="font-display text-xl font-bold text-[#ebd074]">
            Árboles de Talentos · {{ className || 'WoW Forever' }}
          </h2>
          <p class="text-xs text-[#9da7c0]">
            Pasá el mouse por cualquier ícono para leer el rango y descripción oficial · hacé clic para abrirlo en Wowhead Forever.
          </p>
        </div>
      </div>

      <div class="flex flex-wrap items-center gap-2.5">
        <WowRoleBadge
          :role="activeGroup?.role || characterRole"
          :spec-name="primarySpecName"
          :points-split="displaySplit"
          variant="pill"
        />

        <span class="rounded-full border border-[#d4af37]/35 bg-[#0b1020] px-3 py-1 font-mono text-xs font-bold text-[#ebd074] tabular-nums">
          {{ totalSpentPoints }} pts gastados
        </span>

        <!-- Selector de Doble Especialización (si tiene >1 grupo) -->
        <div
          v-if="talentGroups.length > 1"
          class="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#0b1020] p-1"
          role="group"
          aria-label="Seleccionar especialización"
        >
          <button
            v-for="(grp, gIdx) in talentGroups"
            :key="gIdx"
            type="button"
            class="rounded-lg px-2.5 py-1 text-xs font-semibold transition"
            :class="
              selectedSpecIndex === gIdx
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'text-[#9da7c0] hover:text-[#f3ede0]'
            "
            @click="selectedSpecIndex = gIdx"
          >
            {{ grp.primarySpec || `Spec ${gIdx + 1}` }}
            <span v-if="grp.isActive" class="ml-1 text-[10px] opacity-80">★</span>
          </button>
        </div>
      </div>
    </div>

    <!-- Estado cargando catálogo -->
    <div v-if="catalogLoading" class="py-16 text-center text-sm text-[#9da7c0]">
      Cargando árboles de talentos de {{ className || 'la clase' }}…
    </div>

    <!-- Sin catálogo para la clase -->
    <div v-else-if="enrichedTrees.length === 0" class="py-12 text-center">
      <Sparkles class="mx-auto h-9 w-9 text-[#d4af37]/50" aria-hidden="true" />
      <p class="mt-3 font-display text-lg text-[#ebd074]">Árbol de talentos no disponible</p>
      <p class="mt-1 text-xs text-[#9da7c0]">
        No encontramos el árbol base de esta clase todavía.
      </p>
    </div>

    <!-- 3 ÁRBOLES DE TALENTOS CLÁSICOS DE WOW (4 COLUMNAS × 7 FILAS) -->
    <div v-else class="mt-5">
      <div
        v-if="totalSpentPoints === 0"
        class="mb-4 rounded-xl border border-[#d4af37]/30 bg-[#d4af37]/8 px-4 py-2.5 text-xs text-[#ebd074]"
      >
        {{
          characterLevel < 10
            ? 'Este personaje todavía no llegó a nivel 10 (mostrando el árbol completo de su clase en 0/0/0).'
            : 'Sin puntos de talento asignados actualmente (mostrando el árbol completo de su clase).'
        }}
      </div>

      <div class="grid grid-cols-1 gap-5 lg:grid-cols-3">
        <article
          v-for="(tree, treeIdx) in enrichedTrees"
          :key="tree.id || tree.name"
          class="flex flex-col rounded-2xl border border-[#d4af37]/35 bg-[#090e1c] shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]"
          :style="{ backgroundImage: tree.theme.glow }"
        >
          <!-- Encabezado de cada rama con ícono oficial de especialización -->
          <header class="flex items-center justify-between gap-2.5 border-b border-white/10 bg-[#0d1426]/85 px-4 py-3 rounded-t-2xl">
            <div class="flex min-w-0 items-center gap-2.5">
              <img
                v-if="tree.iconId"
                :src="iconUrl(tree.iconId)"
                alt=""
                aria-hidden="true"
                width="34"
                height="34"
                loading="lazy"
                class="h-8.5 w-8.5 shrink-0 rounded-full border-2 border-[#d4af37]/70 bg-[#070b16] object-cover shadow"
              />
              <div class="min-w-0">
                <h3 class="truncate font-display text-base font-bold text-[#f3ede0]">
                  {{ tree.name }}
                </h3>
                <p class="text-[11px] text-[#8f9bb8]">
                  {{ tree.spentPoints > 0 ? `${tree.spentPoints} puntos invertidos` : 'Sin puntos' }}
                </p>
              </div>
            </div>

            <span
              class="flex h-8 min-w-[2.25rem] items-center justify-center rounded-lg border px-2 font-mono text-sm font-bold tabular-nums"
              :class="
                tree.spentPoints > 0
                  ? 'border-[#ffd100]/60 bg-[#ffd100]/12 text-[#ffd100]'
                  : 'border-white/10 bg-[#0a0f1e] text-[#69748f]'
              "
            >
              {{ tree.spentPoints }}
            </span>
          </header>

          <!-- Cuadrícula 4×7 estilo WoW con flechas SVG de prerrequisitos -->
          <div class="relative mx-auto w-full max-w-[340px] px-3 py-4">
            <div
              class="relative grid grid-cols-4"
              :style="{ gridTemplateRows: `repeat(${tree.maxRow}, 66px)` }"
            >
              <!-- Capa SVG de flechas entre nodos -->
              <svg
                v-if="tree.arrows.length > 0"
                class="pointer-events-none absolute inset-0 h-full w-full"
                :viewBox="`0 0 400 ${tree.maxRow * 100}`"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <g v-for="arrow in tree.arrows" :key="arrow.key">
                  <path
                    :d="arrow.d"
                    fill="none"
                    :stroke="arrow.active ? '#ffd100' : 'rgba(148, 163, 184, 0.34)'"
                    stroke-width="6"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                  />
                  <polygon
                    :points="arrow.headPoints"
                    :fill="arrow.active ? '#ffd100' : 'rgba(148, 163, 184, 0.42)'"
                  />
                </g>
              </svg>

              <!-- Nodos de Talento posicionados en su fila/columna exacta -->
              <div
                v-for="node in tree.nodes"
                :key="node.id"
                class="relative flex items-center justify-center"
                :style="{ gridRow: node.row, gridColumn: node.col }"
                @mouseenter="handleNodeEnter(treeIdx, node)"
                @mouseleave="handleNodeLeave"
              >
                <a
                  :href="node.spellId ? wowheadSpellUrl(node.spellId) : undefined"
                  :target="node.spellId ? '_blank' : undefined"
                  :rel="node.spellId ? 'noopener noreferrer' : undefined"
                  :aria-label="`${node.name} (${node.spent}/${node.maxRank})`"
                  class="group relative block h-12 w-12 rounded-lg border-2 bg-[#070b16] transition duration-150 focus-visible:z-30 hover:z-30 hover:scale-105"
                  :class="
                    node.isMaxed
                      ? 'border-[#ffd100] shadow-[0_0_14px_-2px_rgba(255,209,0,0.7)]'
                      : node.isPartial
                        ? 'border-[#40e852] shadow-[0_0_12px_-2px_rgba(64,232,82,0.55)]'
                        : 'border-[#3a455e] opacity-45 grayscale hover:opacity-90 hover:grayscale-0'
                  "
                  @focus="handleNodeEnter(treeIdx, node)"
                  @blur="handleNodeLeave"
                  @click.prevent="handleNodeTap(node)"
                >
                  <img
                    v-if="node.iconId"
                    :src="iconUrl(node.iconId)"
                    alt=""
                    aria-hidden="true"
                    width="48"
                    height="48"
                    loading="lazy"
                    class="h-full w-full rounded-[6px] object-cover"
                  />
                  <!-- Brillo biselado clásico de ícono WoW -->
                  <span
                    class="pointer-events-none absolute inset-0 rounded-[6px] shadow-[inset_0_1px_1px_rgba(255,255,255,0.28),inset_0_-4px_8px_rgba(0,0,0,0.55)]"
                    aria-hidden="true"
                  />

                  <!-- Contador de rango esquina inferior derecha (ej. 5/5) -->
                  <span
                    class="pointer-events-none absolute -right-1.5 -bottom-1.5 rounded border border-black/90 bg-[#070b15]/95 px-1 py-[1px] font-mono text-[10px] font-extrabold leading-none tabular-nums shadow"
                    :class="
                      node.isMaxed
                        ? 'text-[#ffd100]'
                        : node.isPartial
                          ? 'text-[#40e852]'
                          : 'text-[#8c96b0]'
                    "
                  >
                    {{ node.spent }}/{{ node.maxRank }}
                  </span>
                </a>

                <!-- Tooltip oficial estilo WoW al pasar el mouse (desktop) -->
                <div
                  v-if="hoveredNode?.treeIdx === treeIdx && hoveredNode?.node?.id === node.id"
                  role="tooltip"
                  class="pointer-events-none absolute z-50 hidden w-72 rounded-xl border border-[#9ea8bd]/45 bg-[#070c1b]/98 p-3.5 text-left shadow-[0_18px_40px_rgba(0,0,0,0.92)] lg:block"
                  :class="tooltipPositionClass(node)"
                >
                  <div class="flex items-start justify-between gap-2">
                    <p class="text-sm font-bold leading-snug text-white">{{ node.name }}</p>
                    <span
                      class="shrink-0 font-mono text-xs font-bold tabular-nums"
                      :class="
                        node.isMaxed
                          ? 'text-[#ffd100]'
                          : node.isPartial
                            ? 'text-[#40e852]'
                            : 'text-[#9da7c0]'
                      "
                    >
                      Rango {{ node.spent }}/{{ node.maxRank }}
                    </span>
                  </div>

                  <div
                    v-if="node.livePowerCost || node.liveCastTime || node.liveCooldown"
                    class="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-[#e2e8f0]"
                  >
                    <span v-if="node.livePowerCost" class="text-sky-300">{{ node.livePowerCost }}</span>
                    <span v-if="node.liveCastTime">{{ node.liveCastTime }}</span>
                    <span v-if="node.liveCooldown" class="text-[#cbd5e1]">{{ node.liveCooldown }}</span>
                  </div>

                  <p v-if="node.currentDesc" class="mt-2 text-xs leading-relaxed text-[#ffd100]">
                    {{ node.currentDesc }}
                  </p>

                  <div v-if="node.nextDesc" class="mt-2 border-t border-white/10 pt-2">
                    <p class="text-[11px] font-semibold text-white">Siguiente rango:</p>
                    <p class="mt-0.5 text-xs leading-relaxed text-[#ffd100]/90">{{ node.nextDesc }}</p>
                  </div>

                  <p class="mt-2 text-[10px] text-[#7e89a6]">
                    Tocá para fijar detalles o abrir en Wowhead Forever
                  </p>
                </div>
              </div>
            </div>
          </div>
        </article>
      </div>

      <!-- Panel de detalle fijado al tocar un talento (ideal para móvil y para abrir en Wowhead) -->
      <div
        v-if="pinnedNode"
        class="mt-5 rounded-2xl border border-[#ffd100]/45 bg-[#080d1d]/95 p-4 shadow-xl"
      >
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div class="flex items-start gap-3 min-w-0 flex-1">
            <img
              v-if="pinnedNode.iconId"
              :src="iconUrl(pinnedNode.iconId)"
              alt=""
              aria-hidden="true"
              width="44"
              height="44"
              class="h-11 w-11 shrink-0 rounded-lg border-2 object-cover"
              :class="
                pinnedNode.isMaxed
                  ? 'border-[#ffd100]'
                  : pinnedNode.isPartial
                    ? 'border-[#40e852]'
                    : 'border-white/25'
              "
            />
            <div class="min-w-0 flex-1">
              <div class="flex flex-wrap items-center gap-2">
                <h4 class="text-base font-bold text-white">{{ pinnedNode.name }}</h4>
                <span
                  class="rounded border border-white/12 bg-black/50 px-2 py-0.5 font-mono text-xs font-bold tabular-nums"
                  :class="
                    pinnedNode.isMaxed
                      ? 'text-[#ffd100]'
                      : pinnedNode.isPartial
                        ? 'text-[#40e852]'
                        : 'text-[#9da7c0]'
                  "
                >
                  Rango {{ pinnedNode.spent }}/{{ pinnedNode.maxRank }}
                </span>
                <span v-if="pinnedNode.liveCastTime" class="text-xs text-[#cbd5e1]">
                  · {{ pinnedNode.liveCastTime }}
                </span>
                <span v-if="pinnedNode.livePowerCost" class="text-xs text-sky-300">
                  · {{ pinnedNode.livePowerCost }}
                </span>
                <span v-if="pinnedNode.liveCooldown" class="text-xs text-[#9da7c0]">
                  · {{ pinnedNode.liveCooldown }}
                </span>
              </div>
              <p v-if="pinnedNode.currentDesc" class="mt-1.5 text-xs leading-relaxed text-[#ffd100]">
                {{ pinnedNode.currentDesc }}
              </p>
              <p v-if="pinnedNode.nextDesc" class="mt-1 text-xs leading-relaxed text-[#cbd5e1]">
                <strong class="text-white">Siguiente rango:</strong> {{ pinnedNode.nextDesc }}
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <a
              v-if="pinnedNode.spellId"
              :href="wowheadSpellUrl(pinnedNode.spellId)"
              target="_blank"
              rel="noopener noreferrer"
              class="btn-outline-gold inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
            >
              Ver en Wowhead
              <ExternalLink class="h-3.5 w-3.5" aria-hidden="true" />
            </a>
            <button
              type="button"
              class="rounded-lg border border-white/15 px-2.5 py-1.5 text-xs text-[#9da7c0] hover:text-white"
              @click="pinnedNode = null"
            >
              Cerrar
            </button>
          </div>
        </div>
      </div>

      <!-- Leyenda visual rápida -->
      <div class="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/8 pt-3 text-xs text-[#8f9bb8]">
        <div class="flex flex-wrap items-center gap-4">
          <span class="inline-flex items-center gap-1.5">
            <span class="h-3 w-3 rounded border-2 border-[#ffd100] bg-[#ffd100]/20" aria-hidden="true" />
            Rango máximo
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="h-3 w-3 rounded border-2 border-[#40e852] bg-[#40e852]/20" aria-hidden="true" />
            Rango parcial
          </span>
          <span class="inline-flex items-center gap-1.5">
            <span class="h-3 w-3 rounded border-2 border-[#3a455e] bg-white/5 opacity-60" aria-hidden="true" />
            Sin puntos
          </span>
        </div>
        <span>Datos oficiales WoW: Forever (EU-RP)</span>
      </div>
    </div>
  </section>
</template>
