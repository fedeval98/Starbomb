<script setup>
import { ref, onMounted, onUnmounted } from 'vue'
import { Lock, Upload, Trash2, X, ChevronLeft, ChevronRight, Plus } from 'lucide-vue-next'
import { apiFetch, uploadImage } from '@/lib/api'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const items = ref([])
const albums = ref([])
const activeAlbum = ref('all')
const loading = ref(true)
const error = ref('')

// Lightbox
const lightboxIndex = ref(-1)

// Panel Admin
const showUploadForm = ref(false)
const uploading = ref(false)
const saving = ref(false)
const form = ref({
  album_name: 'Campaña del Norte',
  title: '',
  description: '',
  image_url: '',
  photographer: '',
  event_date: new Date().toISOString().slice(0, 10),
})

async function loadGallery() {
  loading.value = true
  try {
    const qs = activeAlbum.value !== 'all' ? `?album=${encodeURIComponent(activeAlbum.value)}` : ''
    const data = await apiFetch(`/api/gallery${qs}`)
    items.value = data.items || []
    albums.value = data.albums || []
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function handleFileChange(event) {
  const file = event.target.files?.[0]
  if (!file) return
  uploading.value = true
  error.value = ''
  try {
    const res = await uploadImage(file, 'gallery')
    form.value.image_url = res.url
  } catch (err) {
    error.value = err.message
  } finally {
    uploading.value = false
    event.target.value = ''
  }
}

async function saveGalleryItem() {
  saving.value = true
  error.value = ''
  try {
    await apiFetch('/api/gallery', {
      method: 'POST',
      body: form.value,
    })
    form.value = {
      album_name: form.value.album_name || 'Campaña',
      title: '',
      description: '',
      image_url: '',
      photographer: auth.displayName || 'Oficial Starbomb',
      event_date: new Date().toISOString().slice(0, 10),
    }
    showUploadForm.value = false
    await loadGallery()
  } catch (err) {
    error.value = err.message
  } finally {
    saving.value = false
  }
}

async function deleteItem(item) {
  if (!window.confirm(`¿Eliminar "${item.title}" de la Galería oficial?`)) return
  try {
    await apiFetch(`/api/gallery/${encodeURIComponent(item.id)}`, { method: 'DELETE' })
    lightboxIndex.value = -1
    await loadGallery()
  } catch (err) {
    error.value = err.message
  }
}

function handleKeydown(e) {
  if (lightboxIndex.value === -1) return
  if (e.key === 'Escape') lightboxIndex.value = -1
  if (e.key === 'ArrowRight') lightboxIndex.value = (lightboxIndex.value + 1) % items.value.length
  if (e.key === 'ArrowLeft')
    lightboxIndex.value = (lightboxIndex.value - 1 + items.value.length) % items.value.length
}

onMounted(() => {
  loadGallery()
  window.addEventListener('keydown', handleKeydown)
})

onUnmounted(() => {
  window.removeEventListener('keydown', handleKeydown)
})
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-6">
      <div>
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
            Archivo Fotográfico de la Hermandad
          </span>
          <span class="badge-spark inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
            <Lock class="h-3 w-3" />
            Curada por Oficiales
          </span>
        </div>
        <h1 class="mt-1.5 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Galería Oficial de Starbomb
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Capturas grupales, campañas y momentos históricos publicados por los administradores. Para tus capturas personales, usá tu propio libro en la Biblioteca.
        </p>
      </div>

      <button
        v-if="auth.isAdmin"
        type="button"
        class="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs"
        @click="showUploadForm = !showUploadForm"
      >
        <Plus class="h-4 w-4" />
        {{ showUploadForm ? 'Cerrar panel' : 'Subir foto oficial' }}
      </button>
    </div>

    <p
      v-if="error"
      role="alert"
      class="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
    >
      {{ error }}
    </p>

    <!-- Formulario exclusivo para Admins -->
    <div v-if="auth.isAdmin && showUploadForm" class="grimorio-panel mt-6 rounded-2xl p-6">
      <h2 class="font-display text-lg font-bold text-[#ebd074]">
        Publicar nueva captura en Cloudflare R2 (Solo Admin)
      </h2>
      <form class="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2" @submit.prevent="saveGalleryItem">
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Título de la captura *</label>
          <input v-model="form.title" type="text" required class="grimorio-input" placeholder="Ej: Victoria en el Bastión" />
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Álbum / Campaña *</label>
          <input v-model="form.album_name" type="text" required class="grimorio-input" placeholder="Ej: Campaña del Norte" />
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Fecha del evento</label>
          <input v-model="form.event_date" type="date" class="grimorio-input" />
        </div>
        <div>
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Fotógrafo / Crédito</label>
          <input v-model="form.photographer" type="text" class="grimorio-input" placeholder="Ej: Aldric (Oficial)" />
        </div>
        <div class="sm:col-span-2">
          <label class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Descripción</label>
          <textarea v-model="form.description" rows="2" class="grimorio-input" />
        </div>

        <div class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#0b1020]/75 p-4 sm:col-span-2">
          <div class="flex items-center gap-3">
            <img
              v-if="form.image_url"
              :src="form.image_url"
              alt="Vista previa"
              class="h-14 w-24 rounded-lg object-cover"
            />
            <span class="text-xs text-[#9da7c0]">
              {{ form.image_url ? 'Imagen subida a R2 lista para publicar' : 'Subí una captura (JPG, PNG, WebP · máx 5 MB)' }}
            </span>
          </div>
          <label class="btn-outline-gold inline-flex cursor-pointer items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold">
            <Upload class="h-3.5 w-3.5" />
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
            {{ saving ? 'Publicando…' : 'Publicar en Galería' }}
          </button>
        </div>
      </form>
    </div>

    <!-- Filtro por Álbum -->
    <div class="mt-6 flex flex-wrap gap-2">
      <button
        type="button"
        class="rounded-full px-4 py-1.5 text-xs font-semibold transition"
        :class="
          activeAlbum === 'all'
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeAlbum = 'all'; loadGallery()"
      >
        Todos los álbumes
      </button>
      <button
        v-for="alb in albums"
        :key="alb"
        type="button"
        class="rounded-full px-4 py-1.5 text-xs font-semibold transition"
        :class="
          activeAlbum === alb
            ? 'bg-[#d4af37] text-[#110d04]'
            : 'border border-white/10 bg-[#11182c] text-[#b7c0d8] hover:border-[#d4af37]/45'
        "
        @click="activeAlbum = alb; loadGallery()"
      >
        {{ alb }}
      </button>
    </div>

    <!-- Mosaico de Galería -->
    <div v-if="loading" class="flex min-h-[600px] items-center justify-center text-sm text-[#9da7c0]">
      Cargando galería de la hermandad…
    </div>

    <div v-else class="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <article
        v-for="(item, idx) in items"
        :key="item.id"
        class="grimorio-panel card-hover photo-zoom group flex flex-col overflow-hidden rounded-2xl"
      >
        <button
          type="button"
          :aria-label="`Ampliar foto: ${item.title}`"
          class="block h-56 w-full shrink-0 overflow-hidden bg-[#0a0f1e] text-left"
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
        </button>

        <div class="flex flex-1 flex-col justify-between p-5">
          <div>
            <div class="flex items-center justify-between gap-2 text-xs">
              <span class="font-semibold text-[#ebd074]">{{ item.album_name }}</span>
              <span class="text-[#808ba8] tabular-nums">{{ item.event_date }}</span>
            </div>
            <h2 class="mt-1.5 font-display text-lg font-bold text-[#f3ede0]">{{ item.title }}</h2>
            <p v-if="item.description" class="mt-1.5 line-clamp-3 text-xs leading-relaxed text-[#a8b2cc]">
              {{ item.description }}
            </p>
          </div>

          <div class="mt-4 flex items-center justify-between border-t border-white/10 pt-3 text-[11px] text-[#808ba8]">
            <span>{{ item.photographer }}</span>
            <button
              v-if="auth.isAdmin"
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
      v-if="lightboxIndex >= 0 && items[lightboxIndex]"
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
        v-if="items.length > 1"
        type="button"
        class="fixed left-4 rounded-full border border-white/20 bg-black/60 p-2.5 text-white hover:border-[#ebd074]"
        aria-label="Imagen anterior"
        @click="lightboxIndex = (lightboxIndex - 1 + items.length) % items.length"
      >
        <ChevronLeft class="h-5 w-5" aria-hidden="true" />
      </button>

      <div class="max-w-5xl space-y-3 text-center">
        <img
          :src="items[lightboxIndex].image_url"
          :alt="items[lightboxIndex].title"
          class="mx-auto max-h-[72vh] rounded-xl border border-[#d4af37]/40 object-contain"
        />
        <div class="mx-auto max-w-3xl px-2">
          <p class="text-[11px] font-semibold uppercase tracking-wider text-[#d4af37]">
            {{ items[lightboxIndex].album_name }} · {{ items[lightboxIndex].event_date }}
          </p>
          <p class="mt-1 font-display text-lg font-bold text-[#ebd074] sm:text-xl">
            {{ items[lightboxIndex].title }}
          </p>
          <p v-if="items[lightboxIndex].description" class="mt-1.5 text-xs leading-relaxed text-[#d7deee] sm:text-sm">
            {{ items[lightboxIndex].description }}
          </p>
        </div>
      </div>

      <button
        v-if="items.length > 1"
        type="button"
        class="fixed right-4 rounded-full border border-white/20 bg-black/60 p-2.5 text-white hover:border-[#ebd074]"
        aria-label="Imagen siguiente"
        @click="lightboxIndex = (lightboxIndex + 1) % items.length"
      >
        <ChevronRight class="h-5 w-5" />
      </button>
    </div>
  </section>
</template>
