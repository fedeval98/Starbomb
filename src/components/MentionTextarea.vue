<script setup>
import { ref, computed, nextTick } from 'vue'
import { BookOpen, Swords } from 'lucide-vue-next'
import { findActiveMentionQuery, filterMentionCandidates } from '@/lib/mentions'
import { wowClassColorClass } from '@/lib/wowhead'

const props = defineProps({
  modelValue: { type: String, default: '' },
  directory: { type: Array, default: () => [] },
  id: { type: String, default: '' },
  rows: { type: [Number, String], default: 6 },
  required: { type: Boolean, default: false },
  placeholder: { type: String, default: '' },
  textareaClass: { type: String, default: 'grimorio-input' },
})

const emit = defineEmits(['update:modelValue'])

const textareaRef = ref(null)
const activeMatch = ref(null) // { start, end, query }
const selectedIndex = ref(0)

const suggestions = computed(() => {
  if (!activeMatch.value) return []
  return filterMentionCandidates(props.directory, activeMatch.value.query, 7)
})

const isOpen = computed(() => Boolean(activeMatch.value) && suggestions.value.length > 0)

function refreshMentionMatch() {
  const el = textareaRef.value
  if (!el) {
    activeMatch.value = null
    return
  }
  const next = findActiveMentionQuery(el.value, el.selectionStart)
  activeMatch.value = next
  selectedIndex.value = 0
}

function handleInput(event) {
  emit('update:modelValue', event.target.value)
  refreshMentionMatch()
}

function insertSuggestion(entry) {
  const match = activeMatch.value
  const el = textareaRef.value
  if (!match || !entry) return

  const current = String(props.modelValue || '')
  const insertion = `@${entry.name} `
  const updated = current.slice(0, match.start) + insertion + current.slice(match.end)
  const nextCursor = match.start + insertion.length

  emit('update:modelValue', updated)
  activeMatch.value = null
  selectedIndex.value = 0

  nextTick(() => {
    if (el) {
      el.focus()
      el.setSelectionRange(nextCursor, nextCursor)
    }
  })
}

function handleKeydown(event) {
  if (!isOpen.value) return
  if (event.key === 'ArrowDown') {
    event.preventDefault()
    selectedIndex.value = (selectedIndex.value + 1) % suggestions.value.length
  } else if (event.key === 'ArrowUp') {
    event.preventDefault()
    selectedIndex.value =
      (selectedIndex.value - 1 + suggestions.value.length) % suggestions.value.length
  } else if (event.key === 'Enter' || event.key === 'Tab') {
    event.preventDefault()
    const pick = suggestions.value[selectedIndex.value] || suggestions.value[0]
    if (pick) insertSuggestion(pick)
  } else if (event.key === 'Escape') {
    event.preventDefault()
    activeMatch.value = null
  }
}

function handleBlur() {
  // Retraso mínimo para permitir clic en una opción del menú antes de cerrarlo
  setTimeout(() => {
    activeMatch.value = null
  }, 120)
}
</script>

<template>
  <div class="relative">
    <textarea
      :id="id || undefined"
      ref="textareaRef"
      :value="modelValue"
      :rows="rows"
      :required="required"
      :placeholder="placeholder"
      :class="textareaClass"
      :aria-expanded="isOpen"
      aria-autocomplete="list"
      @input="handleInput"
      @keydown="handleKeydown"
      @click="refreshMentionMatch"
      @keyup.left="refreshMentionMatch"
      @keyup.right="refreshMentionMatch"
      @blur="handleBlur"
    />

    <div
      v-if="isOpen"
      role="listbox"
      aria-label="Mencionar un personaje de Starbomb"
      class="absolute right-0 left-0 z-30 mt-1.5 max-h-60 overflow-y-auto rounded-xl border border-[#ebd074]/55 bg-[#0c1224]/98 p-1.5 shadow-[0_18px_40px_-10px_rgba(0,0,0,0.92)] backdrop-blur-md"
    >
      <p class="px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wider text-[#9da7c0]">
        Mencionar personaje · Enter o clic para insertar
      </p>
      <button
        v-for="(item, idx) in suggestions"
        :key="item.name_key"
        type="button"
        role="option"
        :aria-selected="idx === selectedIndex"
        class="flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left transition"
        :class="
          idx === selectedIndex
            ? 'bg-[#d4af37]/20 text-[#f7e29c]'
            : 'text-[#d7deee] hover:bg-white/6'
        "
        @mousedown.prevent="insertSuggestion(item)"
        @mouseenter="selectedIndex = idx"
      >
        <span class="flex min-w-0 items-center gap-2.5">
          <img
            v-if="item.avatar_url"
            :src="item.avatar_url"
            alt=""
            aria-hidden="true"
            width="28"
            height="28"
            loading="lazy"
            decoding="async"
            class="h-7 w-7 shrink-0 rounded-full border border-[#d4af37]/45 object-cover"
          />
          <span
            v-else
            class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/35 bg-[#19243d] font-display text-[11px] font-bold text-[#ebd074]"
          >
            {{ item.name.slice(0, 2).toUpperCase() }}
          </span>
          <span class="min-w-0">
            <span class="block truncate font-display text-xs font-bold text-[#f3ede0]">
              @{{ item.name }}
            </span>
            <span class="block truncate text-[11px] text-[#8d98b5]">
              <span v-if="item.class_name" :class="wowClassColorClass(item.class_name)">
                {{ item.class_name }}
              </span>
              <template v-if="item.level > 0"> · Nv. {{ item.level }}</template>
              <template v-if="item.race"> · {{ item.race }}</template>
            </span>
          </span>
        </span>

        <span
          class="inline-flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-semibold"
          :class="
            item.book_id
              ? 'border-[#ebd074]/45 bg-[#d4af37]/15 text-[#ebd074]'
              : 'border-white/12 bg-white/5 text-[#9da7c0]'
          "
        >
          <BookOpen v-if="item.book_id" class="h-3 w-3" aria-hidden="true" />
          <Swords v-else class="h-3 w-3" aria-hidden="true" />
          {{ item.book_id ? 'Grimorio' : 'Ficha' }}
        </span>
      </button>
    </div>
  </div>
</template>
