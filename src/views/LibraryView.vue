<script setup>
import { ref, onMounted, watch } from 'vue'
import { Search, BookOpen, Plus, Trash2, UserPlus } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { BOOK_SKINS, WOW_CLASSES, getBookSkin } from '@/lib/skins'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const books = ref([])
const loading = ref(true)
const search = ref('')
const skinFilter = ref('')
const classFilter = ref('')
const onlyMine = ref(false)

async function loadBooks() {
  loading.value = true
  try {
    const params = new URLSearchParams()
    if (search.value.trim()) params.set('q', search.value.trim())
    if (skinFilter.value) params.set('skin', skinFilter.value)
    if (classFilter.value) params.set('class', classFilter.value)
    if (onlyMine.value && auth.isAuthenticated) params.set('mine', '1')
    const query = params.toString()
    const data = await apiFetch(`/api/books${query ? `?${query}` : ''}`)
    books.value = data.books || []
  } catch (err) {
    console.error(err)
  } finally {
    loading.value = false
  }
}

async function deleteBookAdmin(book) {
  if (
    !window.confirm(
      `¿Eliminar definitivamente el libro "${book.book_title}" (${book.name}) y todos sus capítulos?`,
    )
  ) {
    return
  }
  try {
    await apiFetch(`/api/characters/${encodeURIComponent(book.id)}`, { method: 'DELETE' })
    await loadBooks()
  } catch (err) {
    console.error(err)
  }
}

watch([skinFilter, classFilter, onlyMine], loadBooks)
onMounted(loadBooks)
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-6">
      <div>
        <p class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
          Archivo de Personajes
        </p>
        <h1 class="mt-1 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Biblioteca de Starbomb
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Explorá los libros escritos por los aventureros de la hermandad. Cada tomo conserva el skin elegido por su autor.
        </p>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2.5">
        <RouterLink
          :to="auth.isAuthenticated ? '/mi-cuenta?tab=libro' : '/acceso'"
          class="btn-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs"
        >
          <Plus class="h-4 w-4" aria-hidden="true" />
          Crear Libro
        </RouterLink>
        <RouterLink
          :to="auth.isAuthenticated ? '/mi-cuenta?tab=alter' : '/acceso'"
          class="btn-outline-gold inline-flex items-center gap-2 rounded-full px-5 py-2.5 text-xs font-semibold"
        >
          <UserPlus class="h-4 w-4" aria-hidden="true" />
          Agregar Alter
        </RouterLink>
      </div>
    </div>

    <!-- Filtros -->
    <form
      toolname="search_guild_library"
      tooldescription="Buscar y filtrar grimorios de personajes en la Biblioteca de Starbomb por nombre, encuadernación o clase"
      class="mt-6 grid grid-cols-1 gap-3 md:grid-cols-12"
      @submit.prevent="loadBooks"
    >
      <div class="relative md:col-span-5">
        <Search class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7f8aa8]" aria-hidden="true" />
        <input
          v-model="search"
          type="search"
          name="query"
          aria-label="Buscar por personaje, título del libro o jugador"
          placeholder="Buscar por personaje, título del libro o jugador…"
          class="grimorio-input pl-10"
          @input="loadBooks"
        />
      </div>

      <div class="md:col-span-3">
        <select v-model="skinFilter" name="skin" aria-label="Filtrar por skin de libro" class="grimorio-input">
          <option value="">Todos los skins</option>
          <option v-for="skin in BOOK_SKINS" :key="skin.id" :value="skin.id">
            Skin: {{ skin.name }}
          </option>
        </select>
      </div>

      <div class="md:col-span-2">
        <select v-model="classFilter" name="class" aria-label="Filtrar por clase" class="grimorio-input">
          <option value="">Todas las clases</option>
          <option v-for="cls in WOW_CLASSES" :key="cls" :value="cls">
            {{ cls }}
          </option>
        </select>
      </div>

      <div class="flex items-center md:col-span-2">
        <button
          v-if="auth.isAuthenticated"
          type="button"
          class="w-full rounded-xl border px-3 py-2.5 text-xs font-semibold transition"
          :class="
            onlyMine
              ? 'border-[#d4af37] bg-[#d4af37]/20 text-[#ebd074]'
              : 'border-white/15 bg-[#0e1426] text-[#9da7c0] hover:border-[#d4af37]/45'
          "
          @click="onlyMine = !onlyMine"
        >
          {{ onlyMine ? 'Mostrando: Mis libros' : 'Solo mis libros' }}
        </button>
      </div>
    </form>

    <!-- Grid de Libros -->
    <div v-if="loading" class="py-16 text-center text-sm text-[#9da7c0]">
      Cargando tomos de la biblioteca…
    </div>

    <div
      v-else-if="books.length === 0"
      class="grimorio-panel mt-8 rounded-2xl p-12 text-center"
    >
      <BookOpen class="mx-auto h-10 w-10 text-[#d4af37]/60" />
      <p class="mt-3 font-display text-lg text-[#ebd074]">No se encontraron libros con esos filtros</p>
      <p class="mt-1 text-sm text-[#9da7c0]">Probá limpiar la búsqueda o creá un nuevo personaje.</p>
    </div>

    <div v-else class="mt-8 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3">
      <RouterLink
        v-for="book in books"
        :key="book.id"
        :to="`/libro/${book.id}`"
        class="card-hover group flex flex-col justify-between overflow-hidden rounded-2xl p-6 transition"
        :class="getBookSkin(book.book_skin).cssClass"
      >
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2 text-xs">
            <span class="book-pill rounded-full border px-2.5 py-0.5 text-[11px] font-semibold">
              {{ getBookSkin(book.book_skin).short }}
            </span>
            <span class="font-medium book-meta">
              {{ book.chapter_count || 0 }} {{ book.chapter_count === 1 ? 'capítulo' : 'capítulos' }}
            </span>
          </div>

          <div>
            <h2 class="font-display text-xl font-bold leading-snug book-title">
              {{ book.book_title }}
            </h2>
            <p class="mt-1 font-book text-base font-semibold opacity-95">
              {{ book.name }}
              <span class="font-normal opacity-75">· {{ book.class_name }}</span>
              <span
                v-if="book.tracker?.level > 0"
                class="ml-1.5 inline-block rounded-md border px-1.5 py-0.5 font-sans text-[11px] font-bold book-pill"
              >
                Nv. {{ book.tracker.level }}
              </span>
            </p>
            <div v-if="book.tracker?.professions?.length" class="mt-1.5 flex flex-wrap gap-1.5">
              <span
                v-for="prof in book.tracker.professions.slice(0, 2)"
                :key="prof.id"
                class="rounded-md border px-2 py-0.5 font-sans text-[11px] font-medium book-pill"
              >
                {{ prof.name }} {{ prof.skill }}/{{ prof.maxSkill }}
              </span>
            </div>
            <p v-if="book.title" class="font-book text-sm italic book-meta">
              {{ book.title }}
            </p>
          </div>

          <p class="line-clamp-3 font-book text-sm leading-relaxed opacity-85">
            {{ book.summary || 'Sin sinopsis cargada aún. Abrí el tomo para leer sus capítulos.' }}
          </p>
        </div>

        <div class="mt-5 flex items-center justify-between border-t pt-3 text-xs book-meta">
          <span>{{ book.race }} · {{ book.class_name }}</span>
          <div class="flex items-center gap-2">
            <button
              v-if="auth.isAdmin"
              type="button"
              class="rounded-lg border border-rose-500/40 bg-rose-500/10 p-1.5 text-rose-400 transition hover:bg-rose-500/20"
              :title="`Eliminar libro ${book.book_title}`"
              :aria-label="`Eliminar libro ${book.book_title}`"
              @click.prevent.stop="deleteBookAdmin(book)"
            >
              <Trash2 class="h-3.5 w-3.5" />
            </button>
            <span class="font-semibold group-hover:underline">Abrir tomo →</span>
          </div>
        </div>
      </RouterLink>
    </div>
  </section>
</template>
