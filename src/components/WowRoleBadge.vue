<script setup>
import { computed } from 'vue'

const props = defineProps({
  role: { type: String, default: '' }, // 'tank' | 'healer' | 'dps'
  specName: { type: String, default: '' },
  pointsSplit: { type: String, default: '' },
  variant: { type: String, default: 'icon' }, // 'icon' | 'pill'
  size: { type: String, default: 'md' }, // 'sm' | 'md' | 'lg'
})

const ROLE_META = {
  tank: {
    label: 'Tanque',
    short: 'Tank',
    bgClass: 'border-[#5aa5ff]/75 bg-gradient-to-b from-[#1a4380] to-[#0f274d] text-[#93c5fd] shadow-[0_0_12px_-3px_rgba(90,165,255,0.65)]',
    pillClass: 'border-[#5aa5ff]/55 bg-[#163668]/75 text-[#bfdbfe]',
  },
  healer: {
    label: 'Sanador',
    short: 'Healer',
    bgClass: 'border-[#4ade80]/75 bg-gradient-to-b from-[#135334] to-[#0a2f1d] text-[#86efac] shadow-[0_0_12px_-3px_rgba(74,222,128,0.6)]',
    pillClass: 'border-[#4ade80]/55 bg-[#0f3d28]/75 text-[#bbf7d0]',
  },
  dps: {
    label: 'DPS',
    short: 'DPS',
    bgClass: 'border-[#f87171]/75 bg-gradient-to-b from-[#691c27] to-[#3d0f17] text-[#fca5a5] shadow-[0_0_12px_-3px_rgba(248,113,113,0.6)]',
    pillClass: 'border-[#f87171]/55 bg-[#4a1620]/75 text-[#fecaca]',
  },
}

const normalizedRole = computed(() => {
  const r = String(props.role || '').trim().toLowerCase()
  return ROLE_META[r] ? r : 'dps'
})

const meta = computed(() => ROLE_META[normalizedRole.value])

const tooltip = computed(() => {
  const parts = [`Rol: ${meta.value.label}`]
  if (props.specName) parts.push(props.specName)
  if (props.pointsSplit) parts.push(`(${props.pointsSplit})`)
  return parts.join(' · ')
})

const circleSizeClass = computed(() => {
  if (props.size === 'lg') return 'h-9 w-9'
  if (props.size === 'sm') return 'h-6 w-6'
  if (props.size === 'xs') return 'h-4 w-4'
  return 'h-7 w-7'
})

const svgSizeClass = computed(() => {
  if (props.size === 'lg') return 'h-5 w-5'
  if (props.size === 'sm') return 'h-3.5 w-3.5'
  if (props.size === 'xs') return 'h-2.5 w-2.5'
  return 'h-4 w-4'
})
</script>

<template>
  <span
    v-if="variant === 'pill'"
    :title="tooltip"
    class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold"
    :class="meta.pillClass"
  >
    <!-- Escudo Tank -->
    <svg
      v-if="normalizedRole === 'tank'"
      viewBox="0 0 24 24"
      fill="currentColor"
      class="h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <path d="M12 2L4 5.5v6.2c0 4.9 3.4 9.3 8 10.8 4.6-1.5 8-5.9 8-10.8V5.5L12 2zm0 2.6l5.6 2.4v4.7c0 3.7-2.4 7.1-5.6 8.4-3.2-1.3-5.6-4.7-5.6-8.4V7L12 4.6z" />
      <path d="M12 6.5L8 8.3v3.4c0 2.7 1.7 5.2 4 6.2V6.5z" opacity="0.55" />
    </svg>
    <!-- Cruz Healer -->
    <svg
      v-else-if="normalizedRole === 'healer'"
      viewBox="0 0 24 24"
      fill="currentColor"
      class="h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6v-6z" />
    </svg>
    <!-- Espada DPS -->
    <svg
      v-else
      viewBox="0 0 24 24"
      fill="currentColor"
      class="h-3.5 w-3.5 shrink-0"
      aria-hidden="true"
    >
      <path d="M19.8 3.2L15.2 4.1 8.4 10.9 6.8 9.3 5.2 10.9l2.4 2.4-3.8 3.8 1.9 1.9 3.8-3.8 2.4 2.4 1.6-1.6-1.6-1.6 6.8-6.8.9-4.6z" />
    </svg>
    <span>{{ meta.label }}</span>
    <span v-if="specName" class="font-normal opacity-85">· {{ specName }}</span>
    <span v-if="pointsSplit" class="font-mono text-[11px] opacity-80 tabular-nums">({{ pointsSplit }})</span>
  </span>
  <span
    v-else
    role="img"
    :title="tooltip"
    :aria-label="tooltip"
    class="inline-flex shrink-0 items-center justify-center rounded-full border"
    :class="[circleSizeClass, meta.bgClass]"
  >
    <svg
      v-if="normalizedRole === 'tank'"
      viewBox="0 0 24 24"
      fill="currentColor"
      :class="svgSizeClass"
      aria-hidden="true"
    >
      <path d="M12 2L4 5.5v6.2c0 4.9 3.4 9.3 8 10.8 4.6-1.5 8-5.9 8-10.8V5.5L12 2zm0 2.6l5.6 2.4v4.7c0 3.7-2.4 7.1-5.6 8.4-3.2-1.3-5.6-4.7-5.6-8.4V7L12 4.6z" />
      <path d="M12 6.5L8 8.3v3.4c0 2.7 1.7 5.2 4 6.2V6.5z" opacity="0.55" />
    </svg>
    <svg
      v-else-if="normalizedRole === 'healer'"
      viewBox="0 0 24 24"
      fill="currentColor"
      :class="svgSizeClass"
      aria-hidden="true"
    >
      <path d="M9.5 3.5h5v6h6v5h-6v6h-5v-6h-6v-5h6v-6z" />
    </svg>
    <svg
      v-else
      viewBox="0 0 24 24"
      fill="currentColor"
      :class="svgSizeClass"
      aria-hidden="true"
    >
      <path d="M19.8 3.2L15.2 4.1 8.4 10.9 6.8 9.3 5.2 10.9l2.4 2.4-3.8 3.8 1.9 1.9 3.8-3.8 2.4 2.4 1.6-1.6-1.6-1.6 6.8-6.8.9-4.6z" />
    </svg>
  </span>
</template>
