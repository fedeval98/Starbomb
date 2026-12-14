<script setup>
import { ref, computed, onMounted, onUnmounted } from 'vue'
import {
  Image as ImageIcon,
  Swords,
  Timer,
  Users,
  Upload,
  Trash2,
  X,
  ChevronLeft,
  ChevronRight,
  Plus,
} from 'lucide-vue-next'
import { apiFetch, uploadImage } from '@/lib/api'
import { WOW_CLASSIC_DUNGEONS } from '@/lib/boardItems'
import { buildMentionIndex, parseBookMentions } from '@/lib/mentions'
import { useAuthStore } from '@/stores/auth'
import MentionTextarea from '@/components/MentionTextarea.vue'

const auth = useAuthStore()

const items = ref([])
const albums = ref([])
const mentionDirectory = ref([])
const activeAlbum = ref('all')
const activeTypeFilter = ref('all') // 'all' | 'image' | 'dungeon'
const loading = ref(true)
const error = ref('')
const statusMessage = ref('')

// Lightbox
const lightboxIndex = ref(-1)

// Panel de subida (Miembros y Oficiales)
const showUploadForm = ref(false)
const uploading = ref(false)
const saving = ref(false)
const dragOverImage = ref(false)
const form = ref({
  entry_type: 'image', // 'image' | 'dungeon'
  album_name: 'Campaña del Norte',
  title: '',
  description: '',
  image_url: '',
  photographer: '',
  event_date: new Date().toISOString().slice(0, 10),
  dungeon_id: '',
  dungeon_name: '',
  clear_time: '',
  party_members_text: '',
})

const visibleItems = computed(() => {
  if (activeTypeFilter.value === 'all') return items.value
  return items.value.filter((i) => (i.entry_type || 'image') === activeTypeFilter.value)
})

function canDeleteItem(item) {
  if (!auth.isMember || !auth.user) return false
  return auth.isAdmin || (item.uploaded_by && item.uploaded_by === auth.user.id)
}

const mentionIndex = computed(() => buildMentionIndex(mentionDirectory.value))

function partyTokens(text) {
  return parseBookMentions(String(text || ''), mentionIndex.value)
}

function handleDungeonSelect(dungeonId) {
  form.value.dungeon_id = dungeonId
  const found = WOW_CLASSIC_DUNGEONS.find((d) => d.id === dungeonId)
  form.value.dungeon_name = found ? found.name : ''
}

function setEntryType(nextType) {
  form.value.entry_type = nextType
  if (nextType === 'dungeon') {
    form.value.album_name = 'Calabozos'
    if (!form.value.dungeon_id) {
      const def = WOW_CLASSIC_DUNGEONS.find((d) => d.id === 'wf-drowned') || WOW_CLASSIC_DUNGEONS[0]
      if (def) handleDungeonSelect(def.id)
    }
  } else if (form.value.album_name === 'Calabozos') {
    form.value.album_name = 'Campaña'
  }
}

async function loadGallery(force = false) {
  loading.value = true
  try {
    const qs = activeAlbum.value !== 'all' ? `?album=${encodeURIComponent(activeAlbum.value)}` : ''
    const [data, mentionsRes] = await Promise.all([
      apiFetch(`/api/gallery${qs}`, { force }),
      mentionDirectory.value.length > 0
        ? Promise.resolve({ directory: mentionDirectory.value })
        : apiFetch('/api/mentions').catch(() => ({ directory: [] })),
    ])
    items.value = data.items || []
    albums.value = data.albums || []
    if (mentionsRes?.directory) mentionDirectory.value = mentionsRes.directory
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function uploadSelectedFile(rawFile) {
  if (!rawFile || uploading.value) return
  if (!rawFile.type || !rawFile.type.startsWith('image/')) {
    error.value = 'El archivo pegado o seleccionado no es una imagen válida (JPG, PNG, WebP o GIF).'
    return
  }
  const extByMime = {
    'image/png': 'png',
    'image/jpeg': 'jpg',
    'image/webp': 'webp',
    'image/gif': 'gif',
  }
  const ext = extByMime[rawFile.type] || 'png'
  const file = rawFile.name
    ? rawFile
    : new File([rawFile], `captura-galeria.${ext}`, { type: rawFile.type })

  uploading.value = true
  error.value = ''
  try {
    const res = await uploadImage(file, 'gallery')
    form.value.image_url = res.url
  } catch (err) {
    error.value = err.message
  } finally {
    uploading.value = false
  }
}

async function handleFileChange(event) {
  const file = event.target.files?.[0]
  if (!file) return
  try {
    await uploadSelectedFile(file)
  } finally {
    event.target.value = ''
  }
}

function extractImageFromClipboard(clipboardData) {
  if (!clipboardData) return null
  const items = Array.from(clipboardData.items || [])
  for (const item of items) {
    if (item.kind === 'file' && item.type && item.type.startsWith('image/')) {
      const file = item.getAsFile()
      if (file) return file
    }
  }
  const files = Array.from(clipboardData.files || [])
  return files.find((f) => f.type && f.type.startsWith('image/')) || null
}

async function handlePaste(event) {
  if (!auth.isMember || !showUploadForm.value || uploading.value) return
  const pastedImage = extractImageFromClipboard(event.clipboardData)
  if (!pastedImage) return
  event.preventDefault()
  await uploadSelectedFile(pastedImage)
}

async function handleImageDrop(event) {
  dragOverImage.value = false
  if (!auth.isMember || uploading.value) return
  const files = Array.from(event.dataTransfer?.files || [])
  const imageFile = files.find((f) => f.type && f.type.startsWith('image/'))
  if (!imageFile) {
    error.value = 'Arrastrá una imagen válida (JPG, PNG, WebP o GIF).'
    return
  }
  await uploadSelectedFile(imageFile)
}

async function saveGalleryItem() {
  saving.value = true
  error.value = ''
  statusMessage.value = ''
  try {
    const isDungeon = form.value.entry_type === 'dungeon'
    await apiFetch('/api/gallery', {
      method: 'POST',
      body: {
        entry_type: form.value.entry_type,
        album_name: isDungeon ? 'Calabozos' : form.value.album_name || 'Campaña',
        title: form.value.title,
        description: form.value.description,
        image_url: form.value.image_url,
        photographer: form.value.photographer || auth.displayName || 'Miembro Starbomb',
        event_date: form.value.event_date,
        ...(isDungeon
          ? {
              dungeon_id: form.value.dungeon_id,
              dungeon_name: form.value.dungeon_name,
              clear_time: form.value.clear_time,
              party_members_text: form.value.party_members_text,
            }
          : {}),
      },
    })
    form.value = {
      entry_type: 'image',
      album_name: 'Campaña',
      title: '',
      description: '',
      image_url: '',
      photographer: auth.displayName || '',
      event_date: new Date().toISOString().slice(0, 10),
      dungeon_id: '',
      dungeon_name: '',
      clear_time: '',
      party_members_text: '',
    }
    showUploadForm.value = false
    statusMessage.value = isDungeon
      ? '¡Calabozo publicado! Ya figura en la Galería y en el Ranking de Mazmorras del Home.'
      : '¡Imagen publicada en la Galería de la hermandad!'
    await loadGallery(true)
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

async function deleteItem(item) {
  if (!window.confirm(`¿Eliminar "${item.title}" de la Galería?`)) return
  try {
    await apiFetch(`/api/gallery/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
    lightboxIndex.value = -1
    await loadGallery(true)
  } catch (err) {
    error.value = err.message
  }
}

function handleKeydown(e) {
  if (lightboxIndex.value === -1) return
  if (e.key === 'Escape') lightboxIndex.value = -1
  if (e.key === 'ArrowRight')
    lightboxIndex.value = (lightboxIndex.value + 1) % visibleItems.value.length
  if (e.key === 'ArrowLeft')
    lightboxIndex.value =
      (lightboxIndex.value - 1 + visibleItems.value.length) % visibleItems.value.length
}

onMounted(() => {
  loadGallery()
  window.addEventListener('keydown', handleKeydown)
  window.addEventListener('paste', handlePaste)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
  window.removeEventListener('paste', handlePaste)
})
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-6">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
            Archivo Fotográfico y Calabozos
          </span>
          <span class="badge-spark inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
            <Swords class="h-3 w-3" aria-hidden="true" />
            Ranking de Mazmorras activo
          </span>
        </div>
        <h1 class="mt-1.5 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Galería de Starbomb
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Capturas grupales, campañas y récords de calabozos publicados por los miembros. Las capturas de tipo
          <strong class="text-[#ebd074]">Calabozo</strong> alimentan automáticamente el Ranking de Mazmorras en la portada.
        </p>
      </div>

      <button
        v-if="auth.isMember"
        type="button"
        class="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs"
        @click="showUploadForm = !showUploadForm"
      >
        <Plus class="h-4 w-4" aria-hidden="true" />
        {{ showUploadForm ? 'Cerrar panel' : 'Publicar en Galería' }}
      </button>
    </div>

    <p
      v-if="statusMessage"
      class="mt-5 rounded-xl border border-emerald-400/35 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-200"
    >
      {{ statusMessage }}
    </p>

    <p
      v-if="error"
      role="alert"
      class="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
    >
      {{ error }}
    </p>

    <!-- Formulario para Miembros y Oficiales (Imagen o Calabozo) -->
    <div v-if="auth.isMember && showUploadForm" class="grimorio-panel mt-6 rounded-2xl p-6">
      <div class="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-4">
        <div>
          <h2 class="font-display text-lg font-bold text-[#ebd074]">
            Publicar en la Galería de Starbomb
          </h2>
          <p class="mt-0.5 text-xs text-[#9da7c0]">
            Elegí si querés subir una captura libre o registrar un tiempo de Calabozo para el Ranking.
          </p>
        </div>

        <!-- Selector de tipo: Imagen vs Calabozo -->
        <div class="grid grid-cols-2 gap-1.5 rounded-xl border border-white/10 bg-[#0b1020]/85 p-1" role="tablist">
          <button
            type="button"
            role="tab"
            :aria-selected="form.entry_type === 'image'"
            class="inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition"
            :class="
              form.entry_type === 'image'
                ? 'bg-[#d4af37]/25 text-[#f7e29c]'
                : 'text-[#9da7c0] hover:text-white'
            "
            @click="setEntryType('image')"
          >
            <ImageIcon class="h-3.5 w-3.5" aria-hidden="true" />
            Imagen
          </button>
          <button
            type="button"
            role="tab"
            :aria-selected="form.entry_type === 'dungeon'"
            class="inline-flex items-center justify-center gap-1.5 rounded-lg px-3.5 py-1.5 text-xs font-bold transition"
            :class="
              form.entry_type === 'dungeon'
                ? 'bg-[#d4af37]/25 text-[#f7e29c]'
                : 'text-[#9da7c0] hover:text-white'
            "
            @click="setEntryType('dungeon')"
          >
            <Swords class="h-3.5 w-3.5" aria-hidden="true" />
            Calabozo
          </button>
        </div>
      </div>

      <form class="mt-5 grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="saveGalleryItem">
        <!-- Campos específicos de CALABOZO -->
        <template v-if="form.entry_type === 'dungeon'">
          <div>
            <label for="gal-dungeon" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Calabozo / Mazmorra *
            </label>
            <select
              id="gal-dungeon"
              :value="form.dungeon_id"
              required
              class="grimorio-input"
              @change="handleDungeonSelect($event.target.value)"
            >
              <option value="">— Elegir mazmorra —</option>
              <option
                v-for="d in WOW_CLASSIC_DUNGEONS"
                :key="d.id"
                :value="d.id"
              >
                {{ d.name }} (Nv. {{ d.levelRange }}{{ d.forever ? ' · ★ Forever' : '' }})
              </option>
            </select>
          </div>

          <div>
            <label for="gal-time" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Tiempo total (MM:SS o HH:MM:SS) *
            </label>
            <input
              id="gal-time"
              v-model="form.clear_time"
              type="text"
              required
              placeholder="Ej: 28:45 o 1:04:12"
              class="grimorio-input font-mono tabular-nums"
            />
          </div>

          <div class="sm:col-span-2">
            <label for="gal-party" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Miembros del equipo (usá @ para etiquetar personajes) *
            </label>
            <MentionTextarea
              id="gal-party"
              v-model="form.party_members_text"
              :directory="mentionDirectory"
              :rows="2"
              placeholder="Ej: @Yolucho Portuano, @Polaris Delasnieves, @Comandante Luzestelar…"
            />
          </div>

          <div>
            <label for="gal-dungeon-title" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Título (opcional · si lo dejás vacío usa Mazmorra + Tiempo)
            </label>
            <input
              id="gal-dungeon-title"
              v-model="form.title"
              type="text"
              maxlength="100"
              placeholder="Ej: Speedrun limpio sin wipes"
              class="grimorio-input"
            />
          </div>

          <div>
            <label for="gal-dungeon-date" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Fecha del calabozo
            </label>
            <input id="gal-dungeon-date" v-model="form.event_date" type="date" class="grimorio-input" />
          </div>

          <div class="sm:col-span-2">
            <label for="gal-dungeon-desc" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Breve descripción
            </label>
            <textarea
              id="gal-dungeon-desc"
              v-model="form.description"
              rows="2"
              maxlength="400"
              placeholder="Contá brevemente cómo fue la run, loot destacado o alguna anécdota…"
              class="grimorio-input"
            />
          </div>
        </template>

        <!-- Campos de IMAGEN estándar -->
        <template v-else>
          <div>
            <label for="gal-title" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Título de la captura *
            </label>
            <input
              id="gal-title"
              v-model="form.title"
              type="text"
              required
              class="grimorio-input"
              placeholder="Ej: Victoria en el Bastión"
            />
          </div>
          <div>
            <label for="gal-album" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Álbum / Campaña *
            </label>
            <input
              id="gal-album"
              v-model="form.album_name"
              type="text"
              required
              class="grimorio-input"
              placeholder="Ej: Campaña del Norte"
            />
          </div>
          <div>
            <label for="gal-date" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Fecha del evento
            </label>
            <input id="gal-date" v-model="form.event_date" type="date" class="grimorio-input" />
          </div>
          <div>
            <label for="gal-author" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Fotógrafo / Crédito
            </label>
            <input
              id="gal-author"
              v-model="form.photographer"
              type="text"
              class="grimorio-input"
              :placeholder="auth.displayName || 'Tu personaje'"
            />
          </div>
          <div class="sm:col-span-2">
            <label for="gal-desc" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Descripción
            </label>
            <textarea id="gal-desc" v-model="form.description" rows="2" class="grimorio-input" />
          </div>
        </template>

        <!-- Carga de imagen (requerida para ambos modos · botón, Ctrl+V o arrastrar) -->
        <div
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dashed p-4 transition sm:col-span-2"
          :class="
            dragOverImage
              ? 'border-[#ebd074] bg-[#d4af37]/12'
              : 'border-white/15 bg-[#0b1020]/75'
          "
          @dragover.prevent="dragOverImage = true"
          @dragleave.prevent="dragOverImage = false"
          @drop.prevent="handleImageDrop"
        >
          <div class="flex items-center gap-3">
            <img
              v-if="form.image_url"
              :src="form.image_url"
              alt="Vista previa"
              class="h-14 w-24 rounded-lg border border-white/15 object-cover"
            />
            <div class="text-xs text-[#9da7c0]">
              <p class="font-medium text-[#d7deef]">
                {{
                  uploading
                    ? 'Subiendo captura…'
                    : form.image_url
                      ? 'Imagen lista para publicar (podés pegar otra con Ctrl+V para reemplazarla)'
                      : form.entry_type === 'dungeon'
                        ? 'Pegá la captura con Ctrl+V, arrastrala acá o elegí un archivo *'
                        : 'Pegá una imagen con Ctrl+V, arrastrala acá o elegí un archivo *'
                }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#7e89a6]">
                Formatos: JPG, PNG, WebP o GIF · máx. 5 MB
              </p>
            </div>
          </div>
          <label class="btn-outline-gold inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold">
            <Upload class="h-3.5 w-3.5" aria-hidden="true" />
            {{ uploading ? 'Subiendo…' : 'Elegir imagen' }}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              class="hidden"
              :disabled="uploading"
              @change="handleFileChange"
            />
          </label>
        </div>

        <div class="flex justify-end gap-2 sm:col-span-2">
          <button
            type="button"
            class="rounded-xl border border-white/15 px-4 py-2 text-xs text-[#c9d1e4]"
            @click="showUploadForm = false"
          >
            Cancelar
          </button>
          <button
            type="submit"
            :disabled="saving || uploading || !form.image_url"
            class="btn-gold rounded-xl px-5 py-2 text-xs disabled:opacity-50"
          >
            {{
              saving
                ? 'Publicando…'
                : form.entry_type === 'dungeon'
                  ? 'Registrar Calabozo y Publicar'
                  : 'Publicar en Galería'
            }}
          </button>
        </div>
      </form>
    </div>

    <!-- Filtros: Tipo (Todo / Imágenes / Calabozos) + Álbumes -->
    <div class="mt-6 flex flex-wrap items-center gap-2">
      <button
        type="button"
        class="rounded-full px-4 py-1.5 text-xs font-semibold transition"
        :class="
          activeTypeFilter === 'all' && activeAlbum === 'all'
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeTypeFilter = 'all'; activeAlbum = 'all'; loadGallery()"
      >
        Todo
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition"
        :class="
          activeTypeFilter === 'dungeon'
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeTypeFilter = 'dungeon'; activeAlbum = 'all'"
      >
        <Swords class="h-3.5 w-3.5" aria-hidden="true" />
        Calabozos
      </button>
      <button
        type="button"
        class="inline-flex items-center gap-1.5 rounded-full px-4 py-1.5 text-xs font-semibold transition"
        :class="
          activeTypeFilter === 'image'
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeTypeFilter = 'image'; activeAlbum = 'all'"
      >
        <ImageIcon class="h-3.5 w-3.5" aria-hidden="true" />
        Imágenes
      </button>

      <span class="mx-1 h-4 w-px bg-white/15" aria-hidden="true" />

      <button
        v-for="alb in albums"
        :key="alb"
        type="button"
        class="rounded-full px-3.5 py-1.5 text-xs font-semibold transition"
        :class="
          activeAlbum === alb
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeAlbum = alb; activeTypeFilter = 'all'; loadGallery()"
      >
        {{ alb }}
      </button>
    </div>

    <!-- Mosaico de Galería -->
    <div v-if="loading" class="flex min-h-[500px] items-center justify-center text-sm text-[#9da7c0]">
      Cargando galería de la hermandad…
    </div>

    <div
      v-else-if="visibleItems.length === 0"
      class="grimorio-panel mt-8 rounded-2xl p-12 text-center text-sm text-[#9da7c0]"
    >
      Todavía no hay publicaciones en esta categoría.
    </div>

    <div v-else class="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="(item, idx) in visibleItems"
        :key="item.id"
        class="grimorio-panel card-hover photo-zoom group flex flex-col overflow-hidden rounded-2xl"
      >
        <button
          type="button"
          :aria-label="`Ampliar foto: ${item.title}`"
          class="relative block h-56 w-full shrink-0 overflow-hidden bg-[#0a0f1e] text-left"
          @click="lightboxIndex = idx"
        >
          <img
            :src="item.image_url"
            :alt="item.title"
            :loading="idx < 3 ? 'eager' : 'lazy'"
            :fetchpriority="idx === 0 ? 'high' : undefined"
            decoding="async"
            class="h-full w-full object-cover"
          />
          <span
            v-if="item.entry_type === 'dungeon' && item.clear_time_label"
            class="absolute top-3 right-3 inline-flex items-center gap-1 rounded-full border border-[#ebd074]/60 bg-[#090d1a]/88 px-2.5 py-1 font-mono text-xs font-bold text-[#f7e29c] shadow-lg backdrop-blur-sm tabular-nums"
          >
            <Timer class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
            {{ item.clear_time_label }}
          </span>
        </button>

        <div class="flex flex-1 flex-col justify-between p-5">
          <div>
            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <span
                v-if="item.entry_type === 'dungeon'"
                class="inline-flex items-center gap-1 rounded-full border border-[#d4af37]/40 bg-[#d4af37]/15 px-2 py-0.5 text-[11px] font-bold text-[#ebd074]"
              >
                <Swords class="h-3 w-3" aria-hidden="true" />
                {{ item.dungeon_name || 'Calabozo' }}
              </span>
              <span v-else class="font-semibold text-[#ebd074]">{{ item.album_name }}</span>
              <span class="text-[#808ba8] tabular-nums">{{ item.event_date }}</span>
            </div>

            <h2 class="mt-2 font-display text-lg font-bold text-[#f3ede0]">{{ item.title }}</h2>

            <!-- Miembros del equipo (para Calabozos) -->
            <div
              v-if="item.entry_type === 'dungeon' && item.party_members_text"
              class="mt-2 flex flex-wrap items-center gap-1 text-xs leading-relaxed text-[#c9d1e4]"
            >
              <Users class="mr-0.5 h-3.5 w-3.5 shrink-0 text-[#ebd074]" aria-hidden="true" />
              <template v-for="(tok, tIdx) in partyTokens(item.party_members_text)" :key="tIdx">
                <RouterLink
                  v-if="tok.type === 'mention' && tok.target?.to"
                  :to="tok.target.to"
                  class="rounded-md bg-[#d4af37]/15 px-1.5 py-0.5 font-semibold text-[#f7e29c] transition hover:bg-[#d4af37]/30 hover:underline"
                >
                  {{ tok.raw }}
                </RouterLink>
                <span v-else>{{ tok.text }}</span>
              </template>
            </div>

            <p v-if="item.description" class="mt-2 line-clamp-3 text-xs leading-relaxed text-[#a8b2cc]">
              {{ item.description }}
            </p>
          </div>

          <div class="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-[#808ba8]">
            <span>{{ item.photographer }}</span>
            <button
              v-if="canDeleteItem(item)"
              type="button"
              class="inline-flex items-center gap-1 text-rose-400 hover:underline"
              @click="deleteItem(item)"
            >
              <Trash2 class="h-3.5 w-3.5" aria-hidden="true" />
              Eliminar
            </button>
          </div>
        </div>
      </article>
    </div>

    <!-- Lightbox en pantalla completa -->
    <div
      v-if="lightboxIndex >= 0 && visibleItems[lightboxIndex]"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Visor de imagen"
      @click.self="lightboxIndex = -1"
    >
      <button
        type="button"
        class="fixed top-5 right-5 rounded-full border border-white/20 bg-black/60 p-2 text-white hover:border-[#ebd074]"
        aria-label="Cerrar visor"
        @click="lightboxIndex = -1"
      >
        <X class="h-5 w-5" aria-hidden="true" />
      </button>

      <button
        v-if="visibleItems.length > 1"
        type="button"
        class="fixed left-4 rounded-full border border-white/20 bg-black/60 p-2.5 text-white hover:border-[#ebd074]"
        aria-label="Imagen anterior"
        @click="lightboxIndex = (lightboxIndex - 1 + visibleItems.length) % visibleItems.length"
      >
        <ChevronLeft class="h-5 w-5" aria-hidden="true" />
      </button>

      <div class="max-w-5xl space-y-3 text-center">
        <img
          :src="visibleItems[lightboxIndex].image_url"
          :alt="visibleItems[lightboxIndex].title"
          class="mx-auto max-h-[70vh] rounded-xl border border-[#d4af37]/40 object-contain"
        />
        <div class="mx-auto max-w-3xl px-2">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-[#d4af37]">
            <template v-if="visibleItems[lightboxIndex].entry_type === 'dungeon'">
              {{ visibleItems[lightboxIndex].dungeon_name }} · ⏱ {{ visibleItems[lightboxIndex].clear_time_label }} · {{ visibleItems[lightboxIndex].event_date }}
            </template>
            <template v-else>
              {{ visibleItems[lightboxIndex].album_name }} · {{ visibleItems[lightboxIndex].event_date }}
            </template>
          </p>
          <p class="mt-1 font-display text-lg font-bold text-[#ebd074] sm:text-xl">
            {{ visibleItems[lightboxIndex].title }}
          </p>
          <p
            v-if="visibleItems[lightboxIndex].entry_type === 'dungeon' && visibleItems[lightboxIndex].party_members_text"
            class="mt-1 text-xs font-medium text-[#f3ede0]"
          >
            Equipo: {{ visibleItems[lightboxIndex].party_members_text }}
          </p>
          <p
            v-if="visibleItems[lightboxIndex].description"
            class="mt-1.5 text-xs leading-relaxed text-[#c9d1e4] sm:text-sm"
          >
            {{ visibleItems[lightboxIndex].description }}
          </p>
        </div>
      </div>

      <button
        v-if="visibleItems.length > 1"
        type="button"
        class="fixed right-4 rounded-full border border-white/20 bg-black/60 p-2.5 text-white hover:border-[#ebd074]"
        aria-label="Imagen siguiente"
        @click="lightboxIndex = (lightboxIndex + 1) % visibleItems.length"
      >
        <ChevronRight class="h-5 w-5" aria-hidden="true" />
      </button>
    </div>
  </section>
</template>
