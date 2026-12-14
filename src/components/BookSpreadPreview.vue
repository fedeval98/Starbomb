<script setup>
import { ref, computed, watch, onMounted, onUnmounted } from 'vue'
import { ChevronLeft, ChevronRight, List, Lock } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import {
  BASE_BOOK_SKINS,
  PROFESSION_BOOK_SKINS,
  getBookSkin,
  isBookSkinUnlocked,
} from '@/lib/skins'
import { buildMentionIndex } from '@/lib/mentions'
import {
  buildBookPages,
  computePageMetrics,
  getPageBudgetsForViewport,
} from '@/lib/paginator'
import BookPageLeaf from '@/components/BookPageLeaf.vue'

const props = defineProps({
  character: { type: Object, required: true },
  chapters: { type: Array, default: () => [] },
  activeSkin: { type: String, default: '' },
  mentionDirectory: { type: Array, default: null },
  showSkinSelector: { type: Boolean, default: true },
  canSaveSkin: { type: Boolean, default: false },
  canEditChapters: { type: Boolean, default: false },
  savingSkin: { type: Boolean, default: false },
  maxedProfessions: { type: Array, default: () => [] },
  enableKeyboardNav: { type: Boolean, default: false },
  fitViewport: { type: Boolean, default: false },
})

function isSkinUnlocked(skin) {
  return isBookSkinUnlocked(skin, props.maxedProfessions)
}

const emit = defineEmits(['select-skin', 'edit-chapter', 'delete-chapter'])

const fetchedMentionDirectory = ref([])
const effectiveDirectory = computed(() =>
  Array.isArray(props.mentionDirectory) ? props.mentionDirectory : fetchedMentionDirectory.value,
)
const mentionIndex = computed(() => buildMentionIndex(effectiveDirectory.value))

const currentPageIndex = ref(0)
const bookArticleRef = ref(null)
const measuredWidth = ref(0)
const measuredHeight = ref(0)
const fontsReadyTick = ref(0)
const viewportWidth = ref(typeof window !== 'undefined' ? window.innerWidth : 1440)
const viewportHeight = ref(typeof window !== 'undefined' ? window.innerHeight : 900)

const isDesktop = computed(() => viewportWidth.value >= 768)
const currentSkinId = computed(() => props.activeSkin || props.character?.book_skin || 'pergamino')
const skinObj = computed(() => getBookSkin(currentSkinId.value))

const pageMetrics = computed(() => {
  // Reactiva el cálculo apenas terminan de cargar las fuentes Crimson Pro / Cinzel
  void fontsReadyTick.value
  if (measuredWidth.value > 200 && measuredHeight.value > 200) {
    const leafW = isDesktop.value ? measuredWidth.value / 2 : measuredWidth.value
    return computePageMetrics(leafW, measuredHeight.value, !isDesktop.value)
  }
  return getPageBudgetsForViewport(viewportWidth.value, viewportHeight.value)
})
const bookData = computed(() =>
  buildBookPages(props.character, props.chapters, {
    ...pageMetrics.value,
    mentionIndex: mentionIndex.value,
  }),
)
const pages = computed(() => bookData.value.pages)
const toc = computed(() => bookData.value.toc)

// En desktop mostramos de a 2 hojas pares (0-1, 2-3, 4-5...)
const spreadStart = computed(() => {
  if (!isDesktop.value) return currentPageIndex.value
  return Math.floor(currentPageIndex.value / 2) * 2
})

const leftPage = computed(() => pages.value[spreadStart.value] || pages.value[0])
const rightPage = computed(() => {
  if (!isDesktop.value) return null
  return pages.value[spreadStart.value + 1] || { type: 'colophon' }
})

const hasPrev = computed(() => spreadStart.value > 0)
const hasNext = computed(() => {
  const step = isDesktop.value ? 2 : 1
  return spreadStart.value + step < pages.value.length
})

const pageCounterLabel = computed(() => {
  const total = pages.value.length
  if (!isDesktop.value) {
    return `Hoja ${spreadStart.value + 1} de ${total}`
  }
  const second = Math.min(spreadStart.value + 2, total)
  if (spreadStart.value + 1 === second) {
    return `Hoja ${second} de ${total}`
  }
  return `Hojas ${spreadStart.value + 1}–${second} de ${total}`
})

// Altura adaptativa a la pantalla (entra entero en 1366x768 y nunca tapa texto en móvil)
const bookHeightClass = computed(() => {
  if (props.fitViewport) {
    return 'min-h-[430px] md:h-[clamp(390px,calc(100dvh-245px),620px)]'
  }
  return 'min-h-[440px] md:h-[clamp(440px,calc(100dvh-260px),560px)]'
})

function goToPage(pageIdx) {
  const clamped = Math.max(0, Math.min(pageIdx, Math.max(0, pages.value.length - 1)))
  currentPageIndex.value = isDesktop.value ? Math.floor(clamped / 2) * 2 : clamped
}

function goPrev() {
  if (!hasPrev.value) return
  goToPage(spreadStart.value - (isDesktop.value ? 2 : 1))
}

function goNext() {
  if (!hasNext.value) return
  goToPage(spreadStart.value + (isDesktop.value ? 2 : 1))
}

function handleResize() {
  viewportWidth.value = window.innerWidth
  viewportHeight.value = window.innerHeight
  if (currentPageIndex.value >= pages.value.length) {
    currentPageIndex.value = Math.max(0, pages.value.length - 1)
  }
}

function handleKeydown(e) {
  if (!props.enableKeyboardNav) return
  const tag = e.target?.tagName?.toLowerCase()
  if (tag === 'input' || tag === 'textarea' || tag === 'select' || e.target?.isContentEditable) {
    return
  }
  if (e.key === 'ArrowRight') goNext()
  if (e.key === 'ArrowLeft') goPrev()
}

watch(
  () => props.character?.id,
  () => {
    currentPageIndex.value = 0
  },
)

watch(
  () => pages.value.length,
  (len) => {
    if (currentPageIndex.value >= len) {
      currentPageIndex.value = Math.max(0, len - 1)
    }
  },
)

let resizeObserver = null

onMounted(() => {
  handleResize()
  window.addEventListener('resize', handleResize)
  window.addEventListener('keydown', handleKeydown)
  if (!Array.isArray(props.mentionDirectory)) {
    apiFetch('/api/mentions')
      .then((res) => {
        if (Array.isArray(res?.directory)) {
          fetchedMentionDirectory.value = res.directory
        }
      })
      .catch(() => {})
  }
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    document.fonts.ready.then(() => {
      fontsReadyTick.value++
    })
  }
  if (typeof ResizeObserver !== 'undefined' && bookArticleRef.value) {
    resizeObserver = new ResizeObserver((entries) => {
      const rect = entries[0]?.contentRect
      if (!rect) return
      measuredWidth.value = Math.round(rect.width)
      measuredHeight.value = Math.round(rect.height)
    })
    resizeObserver.observe(bookArticleRef.value)
  }
})

onUnmounted(() => {
  window.removeEventListener('resize', handleResize)
  window.removeEventListener('keydown', handleKeydown)
  if (resizeObserver) resizeObserver.disconnect()
})

function jumpToChapter(chapterId) {
  const entry = toc.value.find((e) => e.chapterId === chapterId)
  if (entry) {
    goToPage(entry.pageNumber - 1)
  }
}

const activeChapter = computed(() => {
  if (leftPage.value?.type === 'chapter' && leftPage.value.chapter) return leftPage.value.chapter
  if (rightPage.value?.type === 'chapter' && rightPage.value.chapter) return rightPage.value.chapter
  return null
})

defineExpose({ goToPage, jumpToChapter, activeChapter })
</script>

<template>
  <div class="flex flex-col gap-3.5 lg:flex-row lg:items-stretch lg:gap-4">
    <!-- Selector de Skin compacto: 6 clásicos + 11 de Maestría de Profesión (300/300) -->
    <aside
      v-if="showSkinSelector"
      aria-label="Selector de skin del libro"
      class="flex shrink-0 flex-col gap-2 lg:max-h-[560px] lg:w-28 lg:overflow-y-auto lg:pr-1"
    >
      <div class="hidden text-center text-[10px] font-semibold tracking-wider text-[#b7c0d8] uppercase lg:block">
        Clásicos
      </div>

      <div class="grid grid-cols-3 gap-1 sm:grid-cols-6 lg:grid-cols-1">
        <button
          v-for="skin in BASE_BOOK_SKINS"
          :key="skin.id"
          type="button"
          class="group flex flex-col items-center gap-1 rounded-xl px-1 py-1 transition lg:px-1.5"
          :class="currentSkinId === skin.id ? 'bg-white/6' : 'opacity-80 hover:opacity-100'"
          :aria-pressed="currentSkinId === skin.id"
          :disabled="savingSkin"
          @click="emit('select-skin', skin.id)"
        >
          <span
            class="h-8 w-8 rounded-full transition-transform duration-200 group-hover:scale-105 xl:h-9 xl:w-9"
            :style="{
              background: skin.swatch,
              boxShadow:
                currentSkinId === skin.id
                  ? `0 0 0 2px #0c1120, 0 0 0 3.5px ${skin.ring}`
                  : '0 0 0 1px rgba(255,255,255,0.2)',
            }"
          />
          <span
            class="text-[10px] font-medium sm:text-[11px]"
            :class="currentSkinId === skin.id ? 'text-[#ebd074]' : 'text-[#9da7c0]'"
          >
            {{ skin.short }}
          </span>
        </button>
      </div>

      <div class="border-t border-white/10 pt-2">
        <div class="mb-1 text-center text-[9px] font-bold tracking-wider text-[#ebd074]/90 uppercase">
          Maestría 300
        </div>
        <div class="grid grid-cols-3 gap-1 sm:grid-cols-6 lg:grid-cols-1">
          <button
            v-for="skin in PROFESSION_BOOK_SKINS"
            :key="skin.id"
            type="button"
            class="group relative flex flex-col items-center gap-1 rounded-xl px-1 py-1 transition lg:px-1.5"
            :class="
              !isSkinUnlocked(skin)
                ? 'cursor-not-allowed opacity-45'
                : currentSkinId === skin.id
                  ? 'bg-white/6'
                  : 'opacity-85 hover:opacity-100'
            "
            :aria-pressed="currentSkinId === skin.id"
            :disabled="savingSkin || !isSkinUnlocked(skin)"
            :title="
              isSkinUnlocked(skin)
                ? `${skin.name} (${skin.requiresProfessionName} 300/300)`
                : `Bloqueado · Llevá ${skin.requiresProfessionName} a 300/300 para desbloquear ${skin.name}`
            "
            @click="isSkinUnlocked(skin) && emit('select-skin', skin.id)"
          >
            <span
              class="relative flex h-8 w-8 items-center justify-center rounded-full transition-transform duration-200"
              :class="isSkinUnlocked(skin) ? 'group-hover:scale-105' : ''"
              :style="{
                background: skin.swatch,
                boxShadow:
                  currentSkinId === skin.id
                    ? `0 0 0 2px #0c1120, 0 0 0 3.5px ${skin.ring}`
                    : '0 0 0 1px rgba(255,255,255,0.2)',
              }"
            >
              <Lock
                v-if="!isSkinUnlocked(skin)"
                class="h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                aria-hidden="true"
              />
            </span>
            <span
              class="text-center text-[9px] leading-tight font-medium sm:text-[10px]"
              :class="currentSkinId === skin.id ? 'text-[#ebd074]' : 'text-[#9da7c0]'"
            >
              {{ skin.requiresProfessionName }}
            </span>
          </button>
        </div>
      </div>

      <span v-if="canSaveSkin && savingSkin" class="text-center text-[10px] text-[#ebd074]">Guardando…</span>
    </aside>

    <!-- Libro Paginado ajustado a la pantalla -->
    <div class="flex min-w-0 flex-1 flex-col gap-3">
      <article
        ref="bookArticleRef"
        class="book-spread flex flex-col"
        :class="[skinObj.cssClass, bookHeightClass]"
        :aria-label="`Libro de ${character.name}`"
      >
        <!-- Sombra central del lomo en desktop -->
        <div
          class="book-spine pointer-events-none absolute inset-y-0 left-1/2 hidden w-10 -translate-x-1/2 md:block"
          aria-hidden="true"
        />

        <div class="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-2">
          <BookPageLeaf
            :page="leftPage"
            :character="character"
            :skin-id="currentSkinId"
            :mention-index="mentionIndex"
            :can-edit="canEditChapters"
            :total-pages="pages.length"
            :total-chapters="chapters.length"
            side="left"
            @jump-page="goToPage"
            @edit-chapter="emit('edit-chapter', $event)"
            @delete-chapter="emit('delete-chapter', $event)"
          />

          <BookPageLeaf
            v-if="isDesktop && rightPage"
            :page="rightPage"
            :character="character"
            :skin-id="currentSkinId"
            :mention-index="mentionIndex"
            :can-edit="canEditChapters"
            :total-pages="pages.length"
            :total-chapters="chapters.length"
            side="right"
            @jump-page="goToPage"
            @edit-chapter="emit('edit-chapter', $event)"
            @delete-chapter="emit('delete-chapter', $event)"
          />
        </div>
      </article>

      <!-- Barra de paginación (siempre separada debajo del libro, nunca superpuesta) -->
      <div class="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-gold)] bg-[#0c1222]/90 px-3 py-2 sm:px-4">
        <div class="flex items-center gap-1.5">
          <button
            type="button"
            class="btn-outline-gold inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-35 sm:px-3"
            :disabled="!hasPrev"
            @click="goPrev"
          >
            <ChevronLeft class="h-4 w-4" />
            <span>Anterior</span>
          </button>

          <button
            v-if="spreadStart > 0"
            type="button"
            class="inline-flex items-center gap-1 rounded-lg border border-white/12 px-2.5 py-1.5 text-xs text-[#b7c0d8] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
            @click="goToPage(0)"
          >
            <List class="h-3.5 w-3.5" />
            <span class="hidden sm:inline">Portada</span>
          </button>
        </div>

        <div class="flex flex-wrap items-center justify-center gap-1.5">
          <span class="font-display text-xs font-semibold text-[#ebd074]">
            {{ pageCounterLabel }}
          </span>
          <template v-if="toc.length > 1">
            <span class="hidden text-white/20 sm:inline">·</span>
            <button
              v-for="entry in toc"
              :key="entry.chapterId"
              type="button"
              class="hidden rounded-md px-2 py-0.5 text-[11px] font-semibold transition sm:inline-block"
              :class="
                leftPage?.chapterId === entry.chapterId || rightPage?.chapterId === entry.chapterId
                  ? 'bg-[#d4af37] text-[#110d04]'
                  : 'bg-white/6 text-[#9da7c0] hover:text-[#ebd074]'
              "
              :title="`Ir a ${entry.title}${entry.subtitle ? ` — ${entry.subtitle}` : ''} (Hoja ${entry.pageNumber})`"
              @click="goToPage(entry.pageNumber - 1)"
            >
              Cap. {{ entry.numeral }}
            </button>
          </template>
        </div>

        <div class="flex items-center gap-2">
          <slot name="footer-action" />
          <button
            type="button"
            class="btn-outline-gold inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-semibold disabled:opacity-35 sm:px-3"
            :disabled="!hasNext"
            @click="goNext"
          >
            <span>Siguiente</span>
            <ChevronRight class="h-4 w-4" />
          </button>
        </div>
      </div>
    </div>
  </div>
</template>
