<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { ArrowLeft, Plus, Pencil, Upload, Save, X, Check, Trash2, BookOpen, Swords, Users, Shield, SmilePlus } from 'lucide-vue-next'
import { apiFetch, uploadImage } from '@/lib/api'
import {
  BASE_BOOK_SKINS,
  BOOK_FORMATS,
  PROFESSION_BOOK_SKINS,
  WOW_RACES,
  getClassesForRace,
  isBookSkinUnlocked,
  matchAllianceRaceClass,
} from '@/lib/skins'
import { extractMentionedCharacters } from '@/lib/mentions'
import { wowClassColorClass } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'
import BookSpreadPreview from '@/components/BookSpreadPreview.vue'
import MentionTextarea from '@/components/MentionTextarea.vue'

const route = useRoute()
const router = useRouter()
const auth = useAuthStore()

const character = ref(null)
const chapters = ref([])
const mentionDirectory = ref([])
const adminUsers = ref([])
const canEdit = ref(false)
const ownerMaxedProfessions = ref([])
const effectiveMaxedProfessions = computed(() => {
  const set = new Set([
    ...(ownerMaxedProfessions.value || []),
    ...(auth.user?.maxed_professions || []),
  ])
  return Array.from(set)
})
const activeSkin = ref('pergamino')
const bookSpreadRef = ref(null)
const chaptersListRef = ref(null)

// Reacciones estilo Discord sobre el libro
const REACTION_EMOTES = [
  { emote: '👍', label: 'Me gustó' },
  { emote: '❤️', label: 'Me encantó' },
  { emote: '🔥', label: 'Épico' },
  { emote: '😂', label: 'Qué risa' },
  { emote: '😮', label: 'Sorprendente' },
  { emote: '😢', label: 'Emotivo' },
  { emote: '⚔️', label: '¡Por la Alianza!' },
  { emote: '👎', label: 'No me gustó' },
]
const reactions = ref([])
const chapterReactions = ref({})
const showReactionPicker = ref(false)
const togglingEmote = ref('')

const activeChapter = computed(() => bookSpreadRef.value?.activeChapter || null)

const activeReactions = computed(() => {
  if (activeChapter.value?.id) {
    return chapterReactions.value[activeChapter.value.id] || []
  }
  return reactions.value || []
})

const activeReactionScopeLabel = computed(() => {
  if (activeChapter.value) {
    return `Capítulo: ${activeChapter.value.title}`
  }
  return 'Portada del Grimorio'
})

const reactionsByEmote = computed(() => {
  const map = {}
  for (const r of activeReactions.value || []) {
    map[r.emote] = r
  }
  return map
})

const totalReactionsCount = computed(() =>
  (activeReactions.value || []).reduce((acc, r) => acc + Number(r.count || 0), 0),
)

watch(
  () => activeChapter.value?.id,
  () => {
    showReactionPicker.value = false
  },
)

function reactionTooltip(r) {
  const meta = REACTION_EMOTES.find((e) => e.emote === r.emote)
  const label = meta?.label || r.emote
  if (!r.users?.length) return label
  const list = r.users.join(', ')
  const extra = r.count > r.users.length ? ` y ${r.count - r.users.length} más` : ''
  return `${label} · ${list}${extra}`
}

async function toggleReaction(emote) {
  if (!character.value) return
  if (!auth.isAuthenticated) {
    flashStatus('Iniciá sesión para dejar tu reacción.')
    return
  }
  if (togglingEmote.value) return
  togglingEmote.value = emote
  error.value = ''
  try {
    const chap = activeChapter.value
    if (chap?.id) {
      const res = await apiFetch(
        `/api/chapters/${encodeURIComponent(chap.id)}/reactions`,
        {
          method: 'POST',
          body: { emote },
        },
      )
      if (Array.isArray(res?.reactions)) {
        chapterReactions.value = {
          ...chapterReactions.value,
          [chap.id]: res.reactions,
        }
      }
    } else {
      const res = await apiFetch(
        `/api/books/${encodeURIComponent(character.value.id)}/reactions`,
        {
          method: 'POST',
          body: { emote },
        },
      )
      if (Array.isArray(res?.reactions)) {
        reactions.value = res.reactions
      }
    }
    showReactionPicker.value = false
  } catch (err) {
    error.value = err.message || 'No se pudo guardar tu reacción.'
  } finally {
    togglingEmote.value = ''
  }
}

const mentionedCharacters = computed(() =>
  extractMentionedCharacters(character.value, chapters.value, mentionDirectory.value),
)

const loading = ref(true)
const error = ref('')
const statusMessage = ref('')
const savingSkin = ref(false)

// Editor de capítulos
const showChapterModal = ref(false)
const editingChapterId = ref(null)
const chapterFormatMode = ref('directo') // 'directo' | 'diario'
const chapterForm = ref({
  title: '',
  subtitle: '',
  content: '',
  image_url: '',
  image_caption: '',
  published: true,
})
const uploadingPhoto = ref(false)
const savingChapter = ref(false)

// Editor de metadatos del libro/personaje
const showMetaModal = ref(false)
const metaForm = ref({})
const uploadingAvatar = ref(false)
const savingMeta = ref(false)

const metaAvailableClasses = computed(() => getClassesForRace(metaForm.value.race || 'Humano'))

watch(
  () => metaForm.value.race,
  (nextRace) => {
    if (!nextRace) return
    const allowed = getClassesForRace(nextRace)
    if (!allowed.includes(metaForm.value.class_name)) {
      metaForm.value.class_name = allowed[0]
    }
  },
)

function flashStatus(msg) {
  statusMessage.value = msg
  setTimeout(() => {
    if (statusMessage.value === msg) statusMessage.value = ''
  }, 3200)
}

async function loadBook(force = false) {
  loading.value = true
  error.value = ''
  try {
    const [data, mentionsRes] = await Promise.all([
      apiFetch(`/api/books/${encodeURIComponent(route.params.id)}`, { force }),
      apiFetch('/api/mentions').catch(() => ({ directory: [] })),
    ])
    character.value = data.character
    chapters.value = data.chapters || []
    mentionDirectory.value = mentionsRes?.directory || []
    canEdit.value = Boolean(data.canEdit)
    ownerMaxedProfessions.value = Array.isArray(data.ownerMaxedProfessions)
      ? data.ownerMaxedProfessions
      : []
    reactions.value = Array.isArray(data.reactions) ? data.reactions : []
    chapterReactions.value =
      data.chapterReactions && typeof data.chapterReactions === 'object'
        ? data.chapterReactions
        : {}
    activeSkin.value = data.character.book_skin || 'pergamino'
  } catch (err) {
    error.value = err.message || 'No se pudo abrir el libro.'
  } finally {
    loading.value = false
  }
}

function handleHeaderEditChapter() {
  if (!chapters.value.length) return
  const active = bookSpreadRef.value?.activeChapter
  if (active) {
    openEditChapter(active)
    return
  }
  if (chapters.value.length === 1) {
    openEditChapter(chapters.value[0])
    return
  }
  if (chaptersListRef.value) {
    chaptersListRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' })
  } else {
    openEditChapter(chapters.value[0])
  }
}

function jumpToChapterInBook(chap) {
  if (!chap?.id) return
  bookSpreadRef.value?.jumpToChapter?.(chap.id)
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

async function handleSelectSkin(skinId) {
  if (!canEdit.value || !character.value) return
  activeSkin.value = skinId
  savingSkin.value = true
  try {
    const res = await apiFetch(`/api/characters/${encodeURIComponent(character.value.id)}`, {
      method: 'PATCH',
      body: { book_skin: skinId },
    })
    character.value = { ...character.value, ...res.character }
    flashStatus('Skin del libro guardado.')
  } catch (err) {
    error.value = err.message
  } finally {
    savingSkin.value = false
  }
}

function openNewChapter() {
  editingChapterId.value = null
  const defaultFormat = character.value?.book_format === 'diario' ? 'diario' : 'directo'
  chapterFormatMode.value = defaultFormat
  chapterForm.value = {
    title: `Capítulo ${chapters.value.length + 1} — `,
    subtitle: '',
    content: '',
    image_url: '',
    image_caption: '',
    published: true,
  }
  showChapterModal.value = true
}

function openEditChapter(chap) {
  editingChapterId.value = chap.id
  chapterFormatMode.value =
    chap.subtitle || character.value?.book_format === 'diario' ? 'diario' : 'directo'
  chapterForm.value = {
    title: chap.title,
    subtitle: chap.subtitle || '',
    content: chap.content,
    image_url: chap.image_url || '',
    image_caption: chap.image_caption || '',
    published: chap.published !== 0,
  }
  showChapterModal.value = true
}

function insertInlineDayHeading() {
  const existingDays = (chapterForm.value.content.match(/(?:^|\n)(?:##\s*)?d[ií]a\s+\d+/gi) || []).length
  const nextDay = existingDays + 1
  const snippet = `## Día ${nextDay}: `
  const cur = String(chapterForm.value.content || '').trimEnd()
  chapterForm.value.content = cur ? `${cur}\n\n${snippet}` : snippet
}

async function handleChapterImageUpload(event) {
  const file = event.target.files?.[0]
  if (!file) return
  uploadingPhoto.value = true
  error.value = ''
  try {
    const res = await uploadImage(file, 'book')
    chapterForm.value.image_url = res.url
    flashStatus('Captura subida a Cloudflare R2.')
  } catch (err) {
    error.value = err.message
  } finally {
    uploadingPhoto.value = false
    event.target.value = ''
  }
}

async function saveChapter() {
  savingChapter.value = true
  error.value = ''
  try {
    const payload = {
      ...chapterForm.value,
      subtitle: chapterFormatMode.value === 'diario' ? String(chapterForm.value.subtitle || '').trim() : '',
    }
    if (editingChapterId.value) {
      await apiFetch(`/api/chapters/${encodeURIComponent(editingChapterId.value)}`, {
        method: 'PATCH',
        body: payload,
      })
      flashStatus('Capítulo actualizado.')
    } else {
      await apiFetch(`/api/books/${encodeURIComponent(character.value.id)}/chapters`, {
        method: 'POST',
        body: payload,
      })
      flashStatus('Capítulo agregado en hoja nueva.')
    }
    showChapterModal.value = false
    await loadBook(true)
  } catch (err) {
    error.value = err.message
  } finally {
    savingChapter.value = false
  }
}

async function deleteChapter(chap) {
  if (!chap) return
  if (!window.confirm(`¿Eliminar "${chap.title}" de este libro?`)) return
  try {
    await apiFetch(`/api/chapters/${encodeURIComponent(chap.id)}`, {
      method: 'DELETE',
    })
    flashStatus('Capítulo eliminado.')
    await loadBook(true)
  } catch (err) {
    error.value = err.message
  }
}

async function loadAdminUsersIfNeeded() {
  if (!auth.isAdmin || adminUsers.value.length > 0) return
  try {
    const data = await apiFetch('/api/admin/users')
    adminUsers.value = data.users || []
  } catch {
    // No bloquear la edición de metadatos si falla la lista auxiliar
  }
}

function applyRosterCharacterToMeta(nameKey) {
  if (!nameKey) return
  const found = mentionDirectory.value.find((p) => p.name_key === nameKey)
  if (!found) return
  metaForm.value.name = found.name
  const matched = matchAllianceRaceClass(found.race, found.class_name)
  metaForm.value.race = matched.race
  metaForm.value.class_name = matched.class_name
  if (found.avatar_url) {
    metaForm.value.avatar_url = found.avatar_url
  }
}

function openMetaEditor() {
  const matched = matchAllianceRaceClass(character.value.race, character.value.class_name)
  metaForm.value = {
    name: character.value.name,
    title: character.value.title,
    race: matched.race,
    class_name: matched.class_name,
    avatar_url: character.value.avatar_url || '',
    book_title: character.value.book_title,
    book_skin: character.value.book_skin,
    book_format: character.value.book_format || 'directo',
    summary: character.value.summary,
    user_id: character.value.user_id || '',
  }
  showMetaModal.value = true
  if (auth.isAdmin) {
    loadAdminUsersIfNeeded()
  }
}

async function handleAvatarUpload(event) {
  const file = event.target.files?.[0]
  if (!file) return
  uploadingAvatar.value = true
  try {
    const res = await uploadImage(file, 'avatar')
    metaForm.value.avatar_url = res.url
  } catch (err) {
    error.value = err.message
  } finally {
    uploadingAvatar.value = false
    event.target.value = ''
  }
}

async function saveMeta() {
  savingMeta.value = true
  error.value = ''
  try {
    const payload = { ...metaForm.value }
    if (!auth.isAdmin) {
      delete payload.user_id
    }
    const res = await apiFetch(`/api/characters/${encodeURIComponent(character.value.id)}`, {
      method: 'PATCH',
      body: payload,
    })
    character.value = { ...character.value, ...res.character }
    activeSkin.value = res.character.book_skin
    showMetaModal.value = false
    flashStatus('Ficha del libro actualizada.')
    await loadBook(true)
  } catch (err) {
    error.value = err.message
  } finally {
    savingMeta.value = false
  }
}

async function deleteBook() {
  if (!character.value) return
  if (
    !window.confirm(
      `¿Eliminar definitivamente el libro "${character.value.book_title}" (${character.value.name}) y todos sus capítulos?`,
    )
  ) {
    return
  }
  try {
    await apiFetch(`/api/characters/${encodeURIComponent(character.value.id)}`, {
      method: 'DELETE',
    })
    router.push('/biblioteca')
  } catch (err) {
    error.value = err.message
  }
}

watch(() => route.params.id, loadBook)
onMounted(loadBook)
</script>

<template>
  <section class="mx-auto max-w-7xl px-3 py-3 sm:px-6 sm:py-4 lg:px-8">
    <div class="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div class="flex flex-wrap items-center gap-3">
        <button
          type="button"
          class="inline-flex items-center gap-2 text-xs font-semibold text-[#9da7c0] transition hover:text-[#ebd074]"
          @click="router.push('/biblioteca')"
        >
          <ArrowLeft class="h-4 w-4" />
          Volver a la Biblioteca
        </button>

        <div
          v-if="character?.tracker && (character.tracker.level > 0 || character.tracker.professions?.length)"
          class="flex flex-wrap items-center gap-1.5 text-[11px]"
        >
          <span
            v-if="character.tracker.level > 0"
            class="rounded-full border border-[#ebd074]/45 bg-[#d4af37]/15 px-2.5 py-0.5 font-bold text-[#ebd074]"
          >
            Nv. {{ character.tracker.level }}
          </span>
          <RouterLink
            v-for="prof in character.tracker.professions?.slice(0, 3)"
            :key="prof.id"
            :to="prof.guideId ? `/profesiones?p=${prof.guideId}&from=${Math.min(299, prof.skill)}` : '/cronicas'"
            class="rounded-full border border-white/12 bg-[#12192d] px-2.5 py-0.5 text-[#c3cbe0] transition hover:border-[#ebd074]/50 hover:text-[#ebd074]"
          >
            {{ prof.name }} {{ prof.skill }}/{{ prof.maxSkill }}
          </RouterLink>
        </div>
      </div>

      <div v-if="canEdit && character" class="flex flex-wrap items-center gap-2">
        <button
          type="button"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          @click="openMetaEditor"
        >
          <Pencil class="h-3.5 w-3.5" aria-hidden="true" />
          Editar Ficha y Portada
        </button>
        <button
          v-if="chapters.length > 0"
          type="button"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-semibold"
          @click="handleHeaderEditChapter"
        >
          <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
          Editar Capítulo
        </button>
        <button
          type="button"
          class="btn-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-1.5 text-xs"
          @click="openNewChapter"
        >
          <Plus class="h-4 w-4" aria-hidden="true" />
          Nuevo Capítulo
        </button>
        <button
          type="button"
          class="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/40 bg-rose-500/10 px-3 py-1.5 text-xs font-semibold text-rose-300 transition hover:bg-rose-500/20"
          title="Eliminar este libro y sus capítulos"
          @click="deleteBook"
        >
          <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
          Eliminar libro
        </button>
      </div>
    </div>

    <div
      v-if="statusMessage"
      role="status"
      class="mb-3 flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-2 text-xs text-emerald-200"
    >
      <Check class="h-4 w-4 shrink-0" />
      {{ statusMessage }}
    </div>

    <div
      v-if="error"
      role="alert"
      class="mb-3 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-2.5 text-xs text-rose-200"
    >
      {{ error }}
    </div>

    <div v-if="loading" class="grimorio-panel rounded-2xl p-16 text-center text-sm text-[#9da7c0]">
      Abriendo las páginas del grimorio…
    </div>

    <div v-else-if="character" class="space-y-4">
      <div class="grimorio-panel rounded-2xl p-3 sm:p-4 lg:p-5">
        <BookSpreadPreview
          ref="bookSpreadRef"
          :character="character"
          :chapters="chapters"
          :active-skin="activeSkin"
          :mention-directory="mentionDirectory"
          :show-skin-selector="canEdit"
          :can-save-skin="canEdit"
          :can-edit-chapters="canEdit"
          :saving-skin="savingSkin"
          :maxed-professions="effectiveMaxedProfessions"
          :enable-keyboard-nav="true"
          :fit-viewport="true"
          @select-skin="handleSelectSkin"
          @edit-chapter="openEditChapter"
          @delete-chapter="deleteChapter"
        />

        <!-- Barra de reacciones estilo Discord (por capítulo actual o portada) -->
        <div
          class="mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-white/10 pt-3.5"
          :aria-label="`Reacciones de ${activeReactionScopeLabel}`"
        >
          <div class="flex flex-wrap items-center gap-1.5">
            <span
              class="mr-1 inline-flex items-center gap-1 rounded-md border border-[#d4af37]/30 bg-[#d4af37]/10 px-2 py-0.5 text-[11px] font-semibold text-[#ebd074]"
            >
              {{ activeReactionScopeLabel }}
            </span>

            <!-- Reacciones activas -->
            <button
              v-for="r in activeReactions"
              :key="r.emote"
              type="button"
              :disabled="togglingEmote === r.emote"
              :aria-pressed="r.reactedByMe"
              :title="reactionTooltip(r)"
              class="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold transition disabled:opacity-50"
              :class="
                r.reactedByMe
                  ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c] shadow-[0_0_12px_-4px_rgba(212,175,55,0.7)]'
                  : 'border-white/12 bg-[#0b1020]/85 text-[#d7deef] hover:border-[#d4af37]/45 hover:bg-[#141e36]'
              "
              @click="toggleReaction(r.emote)"
            >
              <span class="text-sm leading-none">{{ r.emote }}</span>
              <span class="font-mono text-[11px] tabular-nums">{{ r.count }}</span>
            </button>

            <!-- Accesos rápidos 👍 / 👎 si todavía no tienen votos -->
            <template v-if="activeReactions.length === 0">
              <button
                type="button"
                :disabled="togglingEmote === '👍'"
                title="Me gustó"
                aria-label="Reaccionar con Me gustó"
                class="inline-flex items-center gap-1 rounded-full border border-white/12 bg-[#0b1020]/75 px-2.5 py-1 text-xs font-medium text-[#b7c0d8] transition hover:border-[#d4af37]/45 hover:text-[#f7e29c] disabled:opacity-50"
                @click="toggleReaction('👍')"
              >
                <span class="text-sm leading-none">👍</span>
                <span>Me gustó</span>
              </button>
              <button
                type="button"
                :disabled="togglingEmote === '👎'"
                title="No me gustó"
                aria-label="Reaccionar con No me gustó"
                class="inline-flex items-center gap-1 rounded-full border border-white/12 bg-[#0b1020]/75 px-2.5 py-1 text-xs font-medium text-[#b7c0d8] transition hover:border-rose-400/45 hover:text-rose-200 disabled:opacity-50"
                @click="toggleReaction('👎')"
              >
                <span class="text-sm leading-none">👎</span>
              </button>
            </template>

            <!-- Botón + estilo Discord para abrir selector completo de emotes -->
            <div class="relative">
              <button
                type="button"
                :aria-expanded="showReactionPicker"
                aria-label="Agregar reacción"
                title="Agregar reacción"
                class="inline-flex items-center gap-1 rounded-full border border-dashed border-white/20 bg-white/5 px-2.5 py-1 text-xs font-medium text-[#9da7c0] transition hover:border-[#ebd074]/60 hover:bg-[#d4af37]/12 hover:text-[#ebd074]"
                @click="showReactionPicker = !showReactionPicker"
              >
                <SmilePlus class="h-3.5 w-3.5" aria-hidden="true" />
                <span>{{ activeReactions.length > 0 ? '+' : 'Más emotes' }}</span>
              </button>

              <div
                v-if="showReactionPicker"
                class="absolute bottom-full left-0 z-30 mb-2 flex flex-wrap items-center gap-1 rounded-2xl border border-[#d4af37]/40 bg-[#0d1324]/95 p-2 shadow-[0_14px_34px_rgba(0,0,0,0.65)] backdrop-blur-md"
                style="min-width: 248px"
                role="menu"
                aria-label="Elegir emote de reacción"
              >
                <button
                  v-for="item in REACTION_EMOTES"
                  :key="item.emote"
                  type="button"
                  role="menuitem"
                  :title="item.label"
                  :aria-label="item.label"
                  class="flex h-9 w-9 items-center justify-center rounded-xl border text-base transition hover:scale-110"
                  :class="
                    reactionsByEmote[item.emote]?.reactedByMe
                      ? 'border-[#ebd074] bg-[#d4af37]/25'
                      : 'border-transparent bg-white/5 hover:border-[#d4af37]/45 hover:bg-white/10'
                  "
                  @click="toggleReaction(item.emote)"
                >
                  {{ item.emote }}
                </button>
              </div>
            </div>
          </div>

          <div class="text-[11px] text-[#8d98b5]">
            <template v-if="totalReactionsCount > 0">
              {{ totalReactionsCount }} {{ totalReactionsCount === 1 ? 'reacción' : 'reacciones' }}
            </template>
            <template v-else-if="auth.isAuthenticated">
              {{ activeChapter ? '¿Qué te pareció este capítulo? Dejá tu emote' : '¿Qué te pareció este grimorio? Dejá tu emote' }}
            </template>
            <template v-else>
              <RouterLink to="/acceso" class="text-[#ebd074] underline decoration-dotted underline-offset-2 hover:text-white">
                Iniciá sesión
              </RouterLink>
              para reaccionar
            </template>
          </div>
        </div>
      </div>

      <!-- Gestor de Capítulos para el autor / oficiales -->
      <section
        v-if="canEdit && chapters.length > 0"
        ref="chaptersListRef"
        aria-label="Capítulos de este libro"
        class="grimorio-panel rounded-2xl p-4 sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-gold)] pb-3">
          <div class="flex items-center gap-2">
            <BookOpen class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            <h2 class="font-display text-sm font-bold text-[#ebd074]">
              Capítulos del Grimorio ({{ chapters.length }})
            </h2>
          </div>
          <button
            type="button"
            class="btn-outline-gold inline-flex items-center gap-1.5 rounded-lg px-3 py-1 text-xs font-semibold"
            @click="openNewChapter"
          >
            <Plus class="h-3.5 w-3.5" aria-hidden="true" />
            Agregar capítulo
          </button>
        </div>

        <ul class="mt-3 divide-y divide-white/8">
          <li
            v-for="(chap, idx) in chapters"
            :key="chap.id"
            class="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
          >
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded-md border border-[#d4af37]/35 bg-[#d4af37]/12 px-2 py-0.5 font-mono text-[11px] font-bold text-[#ebd074]">
                  Cap. {{ idx + 1 }}
                </span>
                <button
                  type="button"
                  class="truncate text-left font-display text-sm font-bold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                  @click="jumpToChapterInBook(chap)"
                >
                  {{ chap.title }}
                </button>
                <span
                  v-if="chap.subtitle"
                  class="truncate font-book text-xs italic text-[#ebd074]/90"
                >
                  — {{ chap.subtitle }}
                </span>
                <span
                  v-if="chap.published === 0"
                  class="rounded-full border border-amber-400/40 bg-amber-500/15 px-2 py-0.5 text-[10px] font-semibold text-amber-300"
                >
                  Borrador privado
                </span>
              </div>
              <p class="mt-1 line-clamp-1 text-xs text-[#9da7c0]">
                {{ chap.content }}
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <button
                type="button"
                class="rounded-lg border border-white/12 bg-white/5 px-2.5 py-1.5 text-xs font-medium text-[#c9d1e4] transition hover:border-[#ebd074]/50 hover:text-[#ebd074]"
                @click="jumpToChapterInBook(chap)"
              >
                Leer
              </button>
              <button
                type="button"
                class="btn-outline-gold inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
                @click="openEditChapter(chap)"
              >
                <Pencil class="h-3.5 w-3.5" aria-hidden="true" />
                Editar capítulo
              </button>
              <button
                type="button"
                class="rounded-lg border border-rose-500/40 p-1.5 text-rose-400 transition hover:bg-rose-500/15"
                :aria-label="`Eliminar ${chap.title}`"
                title="Eliminar capítulo"
                @click="deleteChapter(chap)"
              >
                <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </li>
        </ul>
      </section>

      <!-- Compañeros mencionados en este tomo (@nombre) -->
      <section
        v-if="mentionedCharacters.length > 0"
        aria-label="Personajes mencionados en este libro"
        class="grimorio-panel rounded-2xl p-4 sm:p-5"
      >
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="flex items-center gap-2">
            <Users class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            <h2 class="font-display text-sm font-bold text-[#ebd074]">
              Personajes mencionados en este tomo ({{ mentionedCharacters.length }})
            </h2>
          </div>
          <span class="text-[11px] text-[#9da7c0]">
            Hacé clic para abrir su Grimorio o Ficha de Armería
          </span>
        </div>

        <div class="mt-3 flex flex-wrap gap-2">
          <RouterLink
            v-for="person in mentionedCharacters"
            :key="person.name_key"
            :to="person.to"
            class="inline-flex items-center gap-2 rounded-xl border border-white/12 bg-[#0c1224]/90 px-3 py-1.5 text-xs transition hover:border-[#ebd074]/60 hover:bg-[#141d36]"
          >
            <img
              v-if="person.avatar_url"
              :src="person.avatar_url"
              :alt="person.name"
              width="24"
              height="24"
              loading="lazy"
              decoding="async"
              class="h-6 w-6 shrink-0 rounded-full border border-[#d4af37]/45 object-cover"
            />
            <span
              v-else
              class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/35 bg-[#19243d] font-display text-[10px] font-bold text-[#ebd074]"
            >
              {{ person.name.slice(0, 2).toUpperCase() }}
            </span>
            <span class="font-display font-bold text-[#f3ede0]">{{ person.name }}</span>
            <span v-if="person.class_name" class="text-[11px]" :class="wowClassColorClass(person.class_name)">
              {{ person.class_name }}
            </span>
            <span
              class="inline-flex items-center gap-1 rounded-full border px-1.5 py-0.5 text-[10px] font-semibold"
              :class="
                person.book_id
                  ? 'border-[#ebd074]/40 bg-[#d4af37]/15 text-[#ebd074]'
                  : 'border-white/10 bg-white/5 text-[#9da7c0]'
              "
            >
              <BookOpen v-if="person.book_id" class="h-2.5 w-2.5" aria-hidden="true" />
              <Swords v-else class="h-2.5 w-2.5" aria-hidden="true" />
              {{ person.book_id ? 'Grimorio' : 'Ficha' }}
            </span>
          </RouterLink>
        </div>
      </section>
    </div>

    <!-- Modal: Crear / Editar Capítulo (con subida de foto personal a R2) -->
    <div
      v-if="showChapterModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Editor de capítulo"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <h2 class="font-display text-xl font-bold text-[#ebd074]">
            {{ editingChapterId ? 'Editar Capítulo' : 'Nuevo Capítulo' }}
          </h2>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="showChapterModal = false"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <form class="mt-5 space-y-4" @submit.prevent="saveChapter">
          <!-- Selector de formato de capítulo -->
          <div>
            <span class="mb-1.5 block text-xs font-semibold text-[#c9d1e4]">
              Formato del capítulo
            </span>
            <div class="grid grid-cols-2 gap-2" role="radiogroup" aria-label="Formato del capítulo">
              <button
                v-for="fmt in BOOK_FORMATS"
                :key="fmt.id"
                type="button"
                role="radio"
                :aria-checked="chapterFormatMode === fmt.id"
                class="rounded-xl border px-3 py-2 text-left transition"
                :class="
                  chapterFormatMode === fmt.id
                    ? 'border-[#ebd074] bg-[#d4af37]/15 text-[#f7e29c]'
                    : 'border-white/10 bg-[#0b1020]/70 text-[#9da7c0] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
                "
                @click="chapterFormatMode = fmt.id"
              >
                <span class="block text-xs font-bold">{{ fmt.name }}</span>
                <span class="mt-0.5 block text-[11px] opacity-80">
                  {{ fmt.id === 'directo' ? 'Solo título de capítulo' : 'Capítulo con Día como subtítulo' }}
                </span>
              </button>
            </div>
          </div>

          <div>
            <label for="chap-title" class="mb-1.5 block text-xs font-semibold text-[#c9d1e4]">
              Título del capítulo
            </label>
            <input
              id="chap-title"
              v-model="chapterForm.title"
              type="text"
              required
              class="grimorio-input"
              :placeholder="
                chapterFormatMode === 'diario'
                  ? 'Ej: Capítulo 1 — Hielo en el Corazón'
                  : 'Ej: III. Las Cenizas de Dalaran'
              "
            />
          </div>

          <div v-if="chapterFormatMode === 'diario'">
            <label for="chap-subtitle" class="mb-1.5 block text-xs font-semibold text-[#c9d1e4]">
              Día / Subtítulo del capítulo (opcional)
            </label>
            <input
              id="chap-subtitle"
              v-model="chapterForm.subtitle"
              type="text"
              maxlength="140"
              class="grimorio-input"
              placeholder="Ej: Día 1: De conejos, troggs y un enano con mal genio"
            />
            <p class="mt-1 text-[11px] text-[#8d98b5]">
              Si un mismo capítulo reúne varios días, también podés escribir <code class="rounded bg-white/8 px-1 py-0.5 font-mono text-[10px] text-[#ebd074]">Día 2: ...</code> o usar el botón «+ Insertar Día» en el relato.
            </p>
          </div>

          <div>
            <div class="mb-1.5 flex flex-wrap items-center justify-between gap-2">
              <label for="chap-content" class="block text-xs font-semibold text-[#c9d1e4]">
                Relato (separá párrafos con una línea en blanco)
              </label>
              <div class="flex flex-wrap items-center gap-2">
                <button
                  v-if="chapterFormatMode === 'diario'"
                  type="button"
                  class="rounded-md border border-[#d4af37]/45 bg-[#d4af37]/12 px-2 py-0.5 text-[11px] font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/25"
                  @click="insertInlineDayHeading"
                >
                  + Insertar Día
                </button>
                <span class="text-[11px] text-[#ebd074]">
                  Tip: escribí <code class="rounded bg-white/8 px-1 py-0.5 font-mono text-[10px]">@nombre</code> para enlazar a otro PJ
                </span>
              </div>
            </div>
            <MentionTextarea
              id="chap-content"
              v-model="chapterForm.content"
              :directory="mentionDirectory"
              :rows="8"
              required
              textarea-class="grimorio-input font-book text-base"
              placeholder="Escribí la historia de tu personaje… Podés mencionar compañeros con @Comandante, @Polaris, etc."
            />
          </div>

          <!-- Foto personal del capítulo (Cloudflare R2) -->
          <div class="rounded-xl border border-white/10 bg-[#0b1020]/70 p-4 space-y-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <span class="text-xs font-semibold text-[#ebd074]">Foto personal del capítulo (opcional)</span>
              <label
                class="btn-outline-gold inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold"
              >
                <Upload class="h-3.5 w-3.5" />
                {{ uploadingPhoto ? 'Subiendo a R2…' : 'Subir captura' }}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  class="hidden"
                  :disabled="uploadingPhoto"
                  @change="handleChapterImageUpload"
                />
              </label>
            </div>

            <div v-if="chapterForm.image_url" class="space-y-2">
              <img
                :src="chapterForm.image_url"
                alt="Vista previa de captura del capítulo"
                class="max-h-44 w-full rounded-lg border border-white/10 object-cover"
              />
              <div class="flex gap-2">
                <input
                  v-model="chapterForm.image_caption"
                  type="text"
                  class="grimorio-input text-xs"
                  placeholder="Pie de foto (ej: Muelle de Ventormenta — Noche de guardia)"
                />
                <button
                  type="button"
                  class="rounded-lg border border-rose-500/40 px-3 text-xs text-rose-300"
                  @click="chapterForm.image_url = ''; chapterForm.image_caption = ''"
                >
                  Quitar
                </button>
              </div>
            </div>
          </div>

          <label class="flex items-center gap-2 text-xs text-[#c9d1e4]">
            <input v-model="chapterForm.published" type="checkbox" class="accent-[#d4af37]" />
            Publicar en la Biblioteca (si lo destildás queda como borrador privado)
          </label>

          <div class="flex justify-end gap-2 pt-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="showChapterModal = false"
            >
              Cancelar
            </button>
            <button
              type="submit"
              :disabled="savingChapter || uploadingPhoto"
              class="btn-gold inline-flex items-center gap-1.5 rounded-xl px-5 py-2 text-xs"
            >
              <Save class="h-3.5 w-3.5" />
              {{ savingChapter ? 'Guardando…' : 'Guardar Capítulo' }}
            </button>
          </div>
        </form>
      </div>
    </div>

    <!-- Modal: Editar Ficha y Portada -->
    <div
      v-if="showMetaModal"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Editar ficha del personaje"
    >
      <div class="grimorio-panel max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl p-6">
        <div class="flex items-center justify-between border-b border-[var(--border-gold)] pb-4">
          <h2 class="font-display text-xl font-bold text-[#ebd074]">Ficha del Personaje y Libro</h2>
          <button
            type="button"
            class="rounded-lg p-1.5 text-[#9da7c0] hover:text-white"
            aria-label="Cerrar"
            @click="showMetaModal = false"
          >
            <X class="h-5 w-5" />
          </button>
        </div>

        <form class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="saveMeta">
          <!-- Controles de Oficial: reasignar dueño y vincular a personaje del roster -->
          <div
            v-if="auth.isAdmin"
            class="space-y-3 rounded-xl border border-[#ebd074]/35 bg-[#0b1020]/80 p-3.5 sm:col-span-2"
          >
            <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#ebd074]">
              <Shield class="h-3.5 w-3.5" aria-hidden="true" />
              Oficial · Asignación de Libro
            </div>
            <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div v-if="adminUsers.length > 0">
                <label for="meta-owner" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Cuenta dueña del libro
                </label>
                <select id="meta-owner" v-model="metaForm.user_id" class="grimorio-input text-xs">
                  <option v-for="u in adminUsers" :key="u.id" :value="u.id">
                    {{ u.main_character_name || u.username }}{{ u.id === auth.user?.id ? ' (Tu cuenta)' : '' }} ({{ u.character_count || 0 }}/{{ auth.maxCharacters }})
                  </option>
                </select>
              </div>
              <div v-if="mentionDirectory.length > 0">
                <label for="meta-roster-link" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Vincular a personaje del roster
                </label>
                <select
                  id="meta-roster-link"
                  value=""
                  class="grimorio-input text-xs"
                  @change="applyRosterCharacterToMeta($event.target.value)"
                >
                  <option value="">— Copiar datos de un PJ de Starbomb —</option>
                  <option
                    v-for="pj in mentionDirectory"
                    :key="pj.name_key"
                    :value="pj.name_key"
                  >
                    {{ pj.name }}{{ pj.class_name ? ` (${pj.class_name})` : '' }}
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Nombre del personaje</label>
            <input v-model="metaForm.name" type="text" required class="grimorio-input" />
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Título / Epíteto</label>
            <input v-model="metaForm.title" type="text" class="grimorio-input" />
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Raza (Alianza)</label>
            <select v-model="metaForm.race" class="grimorio-input">
              <option v-for="r in WOW_RACES" :key="r" :value="r">{{ r }}</option>
            </select>
          </div>
          <div>
            <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Clase disponible</label>
            <select v-model="metaForm.class_name" class="grimorio-input">
              <option v-for="c in metaAvailableClasses" :key="c" :value="c">{{ c }}</option>
            </select>
          </div>
          <div>
            <label for="meta-skin" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Skin del libro</label>
            <select id="meta-skin" v-model="metaForm.book_skin" class="grimorio-input">
              <optgroup label="Skins clásicos">
                <option v-for="s in BASE_BOOK_SKINS" :key="s.id" :value="s.id">{{ s.name }}</option>
              </optgroup>
              <optgroup label="Maestría de Profesión (300/300)">
                <option
                  v-for="s in PROFESSION_BOOK_SKINS"
                  :key="s.id"
                  :value="s.id"
                  :disabled="!isBookSkinUnlocked(s, effectiveMaxedProfessions)"
                >
                  {{ s.name }} ({{ s.requiresProfessionName }} 300){{
                    isBookSkinUnlocked(s, effectiveMaxedProfessions) ? '' : ' 🔒'
                  }}
                </option>
              </optgroup>
            </select>
          </div>
          <div>
            <label for="meta-format" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Formato del libro</label>
            <select id="meta-format" v-model="metaForm.book_format" class="grimorio-input">
              <option v-for="fmt in BOOK_FORMATS" :key="fmt.id" :value="fmt.id">{{ fmt.name }}</option>
            </select>
          </div>
          <div class="sm:col-span-2">
            <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Título del libro</label>
            <input v-model="metaForm.book_title" type="text" required class="grimorio-input" />
          </div>
          <div class="sm:col-span-2">
            <div class="mb-1 flex flex-wrap items-center justify-between gap-2">
              <label for="meta-summary" class="block text-xs font-semibold text-[#c9d1e4]">
                Resumen / Descripción breve
              </label>
              <span class="text-[11px] text-[#9da7c0]">
                También admite <code class="rounded bg-white/8 px-1 py-0.5 font-mono text-[10px] text-[#ebd074]">@nombre</code>
              </span>
            </div>
            <MentionTextarea
              id="meta-summary"
              v-model="metaForm.summary"
              :directory="mentionDirectory"
              :rows="3"
              textarea-class="grimorio-input"
              placeholder="Breve presentación del personaje…"
            />
          </div>

          <div class="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b1020]/70 p-3 sm:col-span-2">
            <div class="flex items-center gap-3">
              <img
                v-if="metaForm.avatar_url"
                :src="metaForm.avatar_url"
                alt="Retrato actual"
                class="h-12 w-12 rounded-full object-cover"
              />
              <span class="text-xs text-[#9da7c0]">
                {{ metaForm.avatar_url ? 'Retrato cargado' : 'Retrato de personaje (opcional)' }}
              </span>
            </div>
            <label class="btn-outline-gold inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold">
              <Upload class="h-3.5 w-3.5" />
              {{ uploadingAvatar ? 'Subiendo…' : 'Subir retrato' }}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif"
                class="hidden"
                :disabled="uploadingAvatar"
                @change="handleAvatarUpload"
              />
            </label>
          </div>

          <div class="flex justify-end gap-2 pt-2 sm:col-span-2">
            <button
              type="button"
              class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
              @click="showMetaModal = false"
            >
              Cancelar
            </button>
            <button type="submit" :disabled="savingMeta" class="btn-gold rounded-xl px-5 py-2 text-xs">
              {{ savingMeta ? 'Guardando…' : 'Guardar cambios' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
