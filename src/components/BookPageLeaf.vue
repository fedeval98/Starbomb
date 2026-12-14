<script setup>
import { computed } from 'vue'
import { Pencil, Trash2, BookOpen } from 'lucide-vue-next'
import { getBookSkin } from '@/lib/skins'
import { parseBookMentions } from '@/lib/mentions'
import { parseDaySubheading } from '@/lib/paginator'

const props = defineProps({
  page: { type: Object, required: true },
  character: { type: Object, required: true },
  skinId: { type: String, default: 'pergamino' },
  mentionIndex: { type: Object, default: null },
  canEdit: { type: Boolean, default: false },
  totalPages: { type: Number, default: 1 },
  totalChapters: { type: Number, default: 0 },
  side: { type: String, default: 'left' },
})

const emit = defineEmits(['jump-page', 'edit-chapter', 'delete-chapter'])

const skinObj = computed(() => getBookSkin(props.skinId))

const initials = computed(() => {
  const name = props.character?.name || 'SB'
  return name
    .split(' ')
    .slice(0, 2)
    .map((w) => w[0])
    .join('')
    .toUpperCase()
})

const renderedBlocks = computed(() => {
  const list = props.page?.paragraphs || []
  const bookFormat = props.character?.book_format === 'diario' ? 'diario' : 'directo'
  let dropCapAssigned = false

  return list.map((raw) => {
    const sub = parseDaySubheading(raw, bookFormat)
    if (sub.isSubheading) {
      return {
        type: 'subheading',
        text: sub.text,
      }
    }

    let useDropCap = false
    if (props.page?.isChapterStart && !dropCapAssigned && raw.length > 0) {
      dropCapAssigned = true
      const startsWithMention =
        raw.startsWith('@') && parseBookMentions(raw, props.mentionIndex)[0]?.type === 'mention'
      useDropCap = !startsWithMention
    }

    return {
      type: 'paragraph',
      text: raw,
      useDropCap,
      firstLetter: useDropCap ? raw.charAt(0) : '',
      restText: useDropCap ? raw.slice(1) : raw,
    }
  })
})

function segmentsFor(text) {
  return parseBookMentions(text, props.mentionIndex)
}

function mentionTooltip(target) {
  if (!target) return ''
  const parts = [target.name]
  if (target.class_name) parts.push(target.class_name)
  if (target.level > 0) parts.push(`Nv. ${target.level}`)
  const action = target.book_id ? 'Abrir su Grimorio' : 'Ver su Ficha en Armería'
  return `${parts.join(' · ')} — ${action}`
}

const isImageOnlyPlate = computed(
  () =>
    props.page?.type === 'chapter' &&
    Boolean(props.page.imageUrl) &&
    (!props.page.paragraphs || props.page.paragraphs.length === 0),
)
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col justify-between p-4 sm:p-6"
    :class="side === 'left' ? 'md:border-r book-meta' : ''"
  >
    <!-- HOJA 1: PORTADA EXCLUSIVA (Personaje + Título, Raza, Clase, Título y Descripción del Libro) -->
    <template v-if="page.type === 'cover'">
      <div class="book-leaf-body flex min-h-0 flex-1 flex-col justify-between overflow-y-auto pr-0.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <span
            class="book-pill rounded-full border px-2.5 py-0.5 text-[11px] font-semibold tracking-wider uppercase"
          >
            {{
              skinObj.requiresProfessionName
                ? `✦ Maestría · ${skinObj.requiresProfessionName} 300`
                : skinObj.name
            }}
          </span>
          <span class="text-xs font-semibold book-meta">
            {{ character.race }} · {{ character.class_name }}
          </span>
        </div>

        <div class="my-auto space-y-3.5 py-2 text-center">
          <div class="flex flex-col items-center gap-2">
            <img
              v-if="character.avatar_url"
              :src="character.avatar_url"
              :alt="`Retrato de ${character.name}`"
              class="h-14 w-14 rounded-full border-2 object-cover shadow-md book-meta sm:h-16 sm:w-16"
            />
            <div
              v-else
              class="flex h-14 w-14 items-center justify-center rounded-full border-2 font-display text-lg font-bold book-meta sm:h-16 sm:w-16"
            >
              {{ initials }}
            </div>
            <div>
              <h3 class="font-display text-xl font-bold leading-tight book-title sm:text-2xl">
                {{ character.name }}
              </h3>
              <p v-if="character.title" class="mt-0.5 font-book text-sm italic book-meta sm:text-base">
                {{ character.title }}
              </p>
            </div>
          </div>

          <div class="mx-auto flex items-center justify-center gap-3 book-meta" aria-hidden="true">
            <span class="h-px w-12 bg-current opacity-35" />
            <span class="text-xs opacity-70">✦</span>
            <span class="h-px w-12 bg-current opacity-35" />
          </div>

          <div class="mx-auto max-w-md space-y-2 px-2">
            <p class="font-display text-sm font-bold tracking-wider uppercase book-title sm:text-base">
              {{ character.book_title }}
            </p>
            <p
              v-if="character.summary"
              class="font-book text-[15px] leading-relaxed opacity-90"
            >
              <template v-for="(seg, sIdx) in segmentsFor(character.summary)" :key="sIdx">
                <RouterLink
                  v-if="seg.type === 'mention'"
                  :to="seg.target.to"
                  :title="mentionTooltip(seg.target)"
                  class="book-mention inline-flex items-center gap-1 rounded px-1 py-0 align-baseline leading-[1.35] font-semibold underline decoration-dotted underline-offset-2 transition"
                >
                  <img
                    v-if="seg.target.avatar_url"
                    :src="seg.target.avatar_url"
                    alt=""
                    aria-hidden="true"
                    width="14"
                    height="14"
                    loading="lazy"
                    decoding="async"
                    class="inline-block h-3.5 w-3.5 shrink-0 self-center rounded-full object-cover ring-1 ring-current/40"
                  />
                  <span>{{ seg.raw }}</span>
                </RouterLink>
                <template v-else>{{ seg.text }}</template>
              </template>
            </p>
          </div>
        </div>
      </div>

      <div class="mt-2.5 flex shrink-0 items-center justify-between border-t pt-2 text-xs book-meta">
        <span class="truncate">
          {{
            character.owner_username && character.owner_username !== character.name
              ? `Jugador: ${character.owner_username}`
              : `Crónica de ${character.name}`
          }}
        </span>
        <span class="font-display text-[11px]">Hoja 1</span>
      </div>
    </template>

    <!-- HOJA DE CAPÍTULO (INICIO O CONTINUACIÓN) -->
    <template v-else-if="page.type === 'chapter'">
      <div class="flex min-h-0 flex-1 flex-col">
        <!-- Encabezado ceremonial cuando el capítulo empieza en hoja nueva -->
        <header v-if="page.isChapterStart" class="mb-3 shrink-0 border-b pb-2.5 text-center book-meta">
          <div class="flex items-center justify-center gap-2 text-[10px] font-bold tracking-[0.26em] uppercase book-meta">
            <span class="h-px w-6 bg-current opacity-40" aria-hidden="true" />
            <span>✦ Capítulo {{ page.chapterNumeral }} ✦</span>
            <span class="h-px w-6 bg-current opacity-40" aria-hidden="true" />
          </div>
          <h4 class="mt-1 font-display text-base font-bold leading-snug book-title sm:text-lg">
            {{ page.chapter.title }}
          </h4>
          <p
            v-if="page.chapter.subtitle"
            class="mt-1 font-book text-[13px] font-semibold italic leading-snug book-meta sm:text-sm"
          >
            {{ page.chapter.subtitle }}
          </p>
          <span
            v-if="page.chapter.published === 0"
            class="mt-1 inline-block rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] font-semibold text-amber-400"
          >
            Borrador privado
          </span>
        </header>

        <!-- Encabezado discreto en hojas de continuación del mismo capítulo -->
        <header
          v-else
          class="mb-2.5 flex shrink-0 items-center justify-between gap-2 border-b pb-1.5 text-[11px] book-meta"
        >
          <span class="truncate font-display tracking-wide uppercase opacity-80">
            {{ character.book_title }} · {{ page.chapter.title }}{{ page.chapter.subtitle ? ` — ${page.chapter.subtitle}` : '' }}
          </span>
          <span class="shrink-0 italic opacity-70">Continuación</span>
        </header>

        <!-- Cuerpo de la hoja (paginado con precisión DOM para evitar scrollbars internas) -->
        <div class="book-leaf-body flex min-h-0 flex-1 flex-col gap-3 overflow-y-auto pr-0.5">
          <div
            v-if="renderedBlocks.length"
            class="space-y-2.5 font-book text-[15px] leading-[1.58] sm:text-[16px]"
          >
            <template v-for="(block, bIdx) in renderedBlocks" :key="bIdx">
              <h5
                v-if="block.type === 'subheading'"
                class="border-b pb-1 font-display text-xs font-bold tracking-wide book-title book-meta sm:text-[13px]"
                :class="bIdx > 0 ? 'pt-1' : ''"
              >
                <span class="mr-1 opacity-70" aria-hidden="true">✦</span>
                <template v-for="(seg, sIdx) in segmentsFor(block.text)" :key="sIdx">
                  <RouterLink
                    v-if="seg.type === 'mention'"
                    :to="seg.target.to"
                    :title="mentionTooltip(seg.target)"
                    class="book-mention inline-flex items-center gap-1 rounded px-1 py-0 align-baseline leading-[1.35] font-semibold underline decoration-dotted underline-offset-2 transition"
                  >
                    <img
                      v-if="seg.target.avatar_url"
                      :src="seg.target.avatar_url"
                      alt=""
                      aria-hidden="true"
                      width="14"
                      height="14"
                      loading="lazy"
                      decoding="async"
                      class="inline-block h-3.5 w-3.5 shrink-0 self-center rounded-full object-cover ring-1 ring-current/40"
                    />
                    <span>{{ seg.raw }}</span>
                  </RouterLink>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </h5>

              <p v-else-if="block.useDropCap">
                <span class="book-dropcap float-left pr-2 font-display text-3xl leading-none font-bold sm:text-4xl">
                  {{ block.firstLetter }}
                </span>
                <template v-for="(seg, sIdx) in segmentsFor(block.restText)" :key="sIdx">
                  <RouterLink
                    v-if="seg.type === 'mention'"
                    :to="seg.target.to"
                    :title="mentionTooltip(seg.target)"
                    class="book-mention inline-flex items-center gap-1 rounded px-1 py-0 align-baseline leading-[1.35] font-semibold underline decoration-dotted underline-offset-2 transition"
                  >
                    <img
                      v-if="seg.target.avatar_url"
                      :src="seg.target.avatar_url"
                      alt=""
                      aria-hidden="true"
                      width="14"
                      height="14"
                      loading="lazy"
                      decoding="async"
                      class="inline-block h-3.5 w-3.5 shrink-0 self-center rounded-full object-cover ring-1 ring-current/40"
                    />
                    <span>{{ seg.raw }}</span>
                  </RouterLink>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </p>

              <p v-else>
                <template v-for="(seg, sIdx) in segmentsFor(block.text)" :key="sIdx">
                  <RouterLink
                    v-if="seg.type === 'mention'"
                    :to="seg.target.to"
                    :title="mentionTooltip(seg.target)"
                    class="book-mention inline-flex items-center gap-1 rounded px-1 py-0 align-baseline leading-[1.35] font-semibold underline decoration-dotted underline-offset-2 transition"
                  >
                    <img
                      v-if="seg.target.avatar_url"
                      :src="seg.target.avatar_url"
                      alt=""
                      aria-hidden="true"
                      width="14"
                      height="14"
                      loading="lazy"
                      decoding="async"
                      class="inline-block h-3.5 w-3.5 shrink-0 self-center rounded-full object-cover ring-1 ring-current/40"
                    />
                    <span>{{ seg.raw }}</span>
                  </RouterLink>
                  <template v-else>{{ seg.text }}</template>
                </template>
              </p>
            </template>
          </div>

          <p
            v-else-if="!page.imageUrl"
            class="my-auto text-center font-book text-base italic opacity-70"
          >
            Esta página aún espera tinta fresca.
          </p>

          <!-- Lámina / Captura personal del capítulo -->
          <figure
            v-if="page.imageUrl"
            class="shrink-0 overflow-hidden rounded-xl border book-meta"
            :class="isImageOnlyPlate ? 'my-auto' : 'mt-auto'"
          >
            <img
              :src="page.imageUrl"
              :alt="page.imageCaption || page.chapter.title"
              class="w-full object-cover"
              :class="isImageOnlyPlate ? 'max-h-64 sm:max-h-72' : 'max-h-36 sm:max-h-40'"
            />
            <figcaption
              v-if="page.imageCaption"
              class="border-t px-3 py-1.5 font-book text-xs italic book-meta"
            >
              <template v-for="(seg, sIdx) in segmentsFor(page.imageCaption)" :key="sIdx">
                <RouterLink
                  v-if="seg.type === 'mention'"
                  :to="seg.target.to"
                  :title="mentionTooltip(seg.target)"
                  class="book-mention inline-flex items-baseline gap-1 rounded px-1 font-semibold not-italic underline decoration-dotted underline-offset-2 transition"
                >
                  <span>{{ seg.raw }}</span>
                </RouterLink>
                <template v-else>{{ seg.text }}</template>
              </template>
            </figcaption>
          </figure>
        </div>
      </div>

      <!-- Pie de hoja con número + acciones de dueño -->
      <div class="mt-2.5 flex shrink-0 items-center justify-between gap-2 border-t pt-2 text-xs book-meta">
        <div class="flex items-center gap-1.5">
          <template v-if="canEdit && page.chapter">
            <button
              type="button"
              class="book-pill inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
              @click="emit('edit-chapter', page.chapter)"
            >
              <Pencil class="h-3 w-3" aria-hidden="true" />
              Editar capítulo
            </button>
            <button
              v-if="page.isChapterStart"
              type="button"
              class="inline-flex items-center rounded-md border border-rose-500/40 p-1 text-rose-400 hover:bg-rose-500/15"
              title="Eliminar capítulo"
              aria-label="Eliminar capítulo"
              @click="emit('delete-chapter', page.chapter)"
            >
              <Trash2 class="h-3 w-3" aria-hidden="true" />
            </button>
          </template>
          <span v-else class="truncate text-[11px] opacity-75">
            {{ character.book_title }}
          </span>
        </div>
        <span class="shrink-0 font-display text-[11px]">
          Hoja {{ page.pageNumber }}
        </span>
      </div>
    </template>

    <!-- HOJA VACÍA (libro sin capítulos) -->
    <template v-else-if="page.type === 'empty'">
      <div class="my-auto space-y-3 text-center">
        <BookOpen class="mx-auto h-9 w-9 opacity-45" />
        <p class="font-display text-base font-bold book-title">Páginas en blanco</p>
        <p class="mx-auto max-w-xs font-book text-sm italic opacity-75">
          Este grimorio aún no tiene capítulos publicados. Cada capítulo nuevo comenzará en una hoja propia.
        </p>
      </div>
      <div class="mt-3 flex justify-end border-t pt-2.5 text-xs book-meta">
        <span class="font-display text-[11px]">Hoja 2</span>
      </div>
    </template>

    <!-- COLOFÓN (hoja final derecha cuando el total de hojas es impar en vista doble) -->
    <template v-else>
      <div class="my-auto flex flex-col items-center justify-center gap-3 text-center">
        <img
          :src="'/logo.webp'"
          alt="Emblema de Starbomb Guild"
          width="48"
          height="48"
          class="h-12 w-12 rounded-full opacity-80 ring-1 ring-current/30"
        />
        <p class="font-display text-sm font-bold tracking-[0.2em] uppercase book-title">
          Fin del Volumen
        </p>
        <p class="font-book text-sm italic opacity-75">
          {{ totalChapters }} {{ totalChapters === 1 ? 'capítulo' : 'capítulos' }} · {{ totalPages }} hojas registradas en Starbomb Guild.
        </p>
        <button
          type="button"
          class="book-pill mt-2 rounded-full border px-4 py-1 text-xs font-semibold"
          @click="emit('jump-page', 0)"
        >
          Volver a la portada
        </button>
      </div>
      <div class="mt-3 flex items-center justify-between border-t pt-2.5 text-[11px] book-meta">
        <span>Archivo de Starbomb</span>
        <span class="font-display">✦</span>
      </div>
    </template>
  </div>
</template>
