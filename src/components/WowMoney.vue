<script setup>
import { computed } from 'vue'

const props = defineProps({
  copper: { type: Number, default: null },
  text: { type: String, default: '' },
  size: { type: String, default: 'sm' }, // 'xs' | 'sm' | 'md' | 'lg'
  prefix: { type: String, default: '' },
  suffix: { type: String, default: '' },
  zeroAsGold: { type: Boolean, default: false },
})

const COIN_ICONS = {
  gold: '/icons/coin-gold.webp',
  silver: '/icons/coin-silver.webp',
  copper: '/icons/coin-copper.webp',
}

const iconSizeClass = computed(() => {
  if (props.size === 'xs') return 'h-3 w-3'
  return 'h-[13px] w-[13px]'
})

const parsed = computed(() => {
  if (props.text) {
    // Soporta strings como "10c", "5p", "50p", "5o", "Libro · 1o", "Misión"
    const match = props.text.match(/^(.*?)(\d+)\s*([opcgsc])\s*$/i)
    if (!match) {
      return { plainText: props.text, parts: [], srText: props.text }
    }
    const lead = match[1].trim()
    const amount = Number.parseInt(match[2], 10)
    const unit = match[3].toLowerCase()
    const coin =
      unit === 'o' || unit === 'g'
        ? 'gold'
        : unit === 'p' || unit === 's'
          ? 'silver'
          : 'copper'
    const unitLabel = coin === 'gold' ? 'oro' : coin === 'silver' ? 'plata' : 'cobre'
    return {
      lead,
      parts: [{ value: amount, coin }],
      srText: `${lead ? `${lead} ` : ''}${amount} ${unitLabel}`,
    }
  }

  const total = Math.max(0, Math.round(Number(props.copper) || 0))
  if (total === 0 && props.zeroAsGold) {
    return {
      lead: '',
      parts: [{ value: 0, coin: 'gold' }],
      srText: '0 oro',
    }
  }

  const gold = Math.floor(total / 10000)
  const silver = Math.floor((total % 10000) / 100)
  const copperVal = total % 100
  const parts = []

  if (gold > 0) parts.push({ value: gold, coin: 'gold' })
  if (silver > 0 || gold > 0) parts.push({ value: silver, coin: 'silver' })
  if (gold === 0 && (copperVal > 0 || parts.length === 0)) {
    parts.push({ value: copperVal, coin: 'copper' })
  }

  const srText = parts
    .map((p) => `${p.value} ${p.coin === 'gold' ? 'oro' : p.coin === 'silver' ? 'plata' : 'cobre'}`)
    .join(' ')

  return { lead: '', parts, srText }
})
</script>

<template>
  <span class="inline-flex items-center gap-1 tabular-nums">
    <span v-if="prefix">{{ prefix }}</span>
    <span v-if="parsed.plainText">{{ parsed.plainText }}</span>
    <template v-else>
      <span v-if="parsed.lead" class="mr-0.5">{{ parsed.lead }}</span>
      <span
        v-for="(part, idx) in parsed.parts"
        :key="`${part.coin}-${idx}`"
        class="inline-flex items-center gap-0.5"
      >
        <span>{{ part.value }}</span>
        <img
          :src="COIN_ICONS[part.coin]"
          alt=""
          aria-hidden="true"
          width="13"
          height="13"
          class="inline-block shrink-0"
          :class="iconSizeClass"
        />
      </span>
      <span class="sr-only">{{ parsed.srText }}</span>
    </template>
    <span v-if="suffix">{{ suffix }}</span>
  </span>
</template>
