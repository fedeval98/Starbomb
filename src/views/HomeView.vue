<script setup>
import { ref, computed, onMounted, defineAsyncComponent } from 'vue'
import { ArrowRight, BookOpen, ScrollText, Image as ImageIcon, Puzzle } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { LOG_CATEGORIES, formatRelativeDate, getCategoryLabel } from '@/lib/skins'
import { characterSheetPath, parseChronicleBlocks, wowQualityPillClass } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'
import GuildBulletinBoard from '@/components/GuildBulletinBoard.vue'
import DungeonSpeedrunRanking from '@/components/DungeonSpeedrunRanking.vue'

const BookSpreadPreview = defineAsyncComponent(() => import('@/components/BookSpreadPreview.vue'))

const auth = useAuthStore()

const featuredBook = ref(null)
const featuredChapters = ref([])
const previewSkin = ref('pergamino')

const logs = ref([])
const activeLogCategory = ref('all')
const loading = ref(true)

const filteredLogs = computed(() => {
  const list =
    activeLogCategory.value === 'all'
      ? logs.value
      : logs.value.filter((l) => l.category === activeLogCategory.value)
  return list.slice(0, 4)
})

async function loadHome() {
  loading.value = true
  try {
    const [booksData, logsData] = await Promise.all([
      apiFetch('/api/books'),
      apiFetch('/api/discord-logs'),
    ])

    logs.value = logsData.logs || []

    const firstBook = booksData.books?.[0]
    if (firstBook) {
      const detail = await apiFetch(`/api/books/${encodeURIComponent(firstBook.id)}`)
      featuredBook.value = detail.character
      featuredChapters.value = detail.chapters || []
      previewSkin.value = detail.character.book_skin || 'pergamino'
    }
  } catch (err) {
    console.error('Error cargando portada:', err)
  } finally {
    loading.value = false
  }
}

onMounted(loadHome)
</script>

<template>
  <div>
    <!-- HERO (Modelo 1: Biblioteca y Taberna a la luz de las velas) -->
    <section
      class="relative flex min-h-[72vh] items-center justify-center overflow-hidden border-b border-[var(--border-gold)]"
    >
      <picture>
        <source
          type="image/webp"
          srcset="/art/hero-tavern-sm.webp 640w, /art/hero-tavern.webp 1376w"
          sizes="100vw"
        />
        <img
          src="/art/hero-tavern.jpg"
          alt="Interior nocturno de la biblioteca y taberna de Starbomb Guild"
          width="1376"
          height="768"
          fetchpriority="high"
          decoding="sync"
          class="absolute inset-0 h-full w-full object-cover object-center"
        />
      </picture>
      <div
        class="absolute inset-0 bg-gradient-to-b from-[#090d1a]/70 via-[#090d1a]/55 to-[#0c1120]"
        aria-hidden="true"
      />
      <div
        class="absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(9,13,26,0.72)_0%,rgba(9,13,26,0.28)_62%,rgba(9,13,26,0.72)_100%)]"
        aria-hidden="true"
      />

      <div class="relative z-10 mx-auto max-w-4xl px-4 py-20 text-center sm:px-6 lg:px-8">
        <p
          class="mb-4 inline-flex items-center gap-2 rounded-full border border-[#d4af37]/45 bg-[#0c1120]/80 px-4 py-1 text-xs font-semibold tracking-[0.2em] text-[#ebd074] uppercase"
        >
          <span class="h-1.5 w-1.5 rounded-full bg-[#e80088]" aria-hidden="true" />
          Hermandad de Rol en Azeroth
        </p>

        <h1
          class="font-display text-4xl font-bold tracking-wide text-[#ebd074] drop-shadow-[0_6px_28px_rgba(0,0,0,0.9)] sm:text-5xl lg:text-6xl"
        >
          Crónicas de Starbomb
        </h1>

        <p
          class="mx-auto mt-5 max-w-2xl font-book text-xl leading-relaxed text-[#f3ede0]/92 sm:text-2xl"
        >
          Historias, grimorios vivos y memoria compartida de nuestra hermandad. Elegí la
          encuadernación de tu personaje y dejá huella en la taberna.
        </p>

        <div class="mt-9 flex flex-wrap items-center justify-center gap-4">
          <RouterLink
            :to="auth.isAuthenticated ? '/mi-cuenta' : '/acceso'"
            class="btn-gold inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm tracking-wide"
          >
            <BookOpen class="h-4 w-4" />
            Abrir mi Libro
          </RouterLink>
          <RouterLink
            to="/biblioteca"
            class="btn-outline-gold inline-flex items-center gap-2 rounded-full px-7 py-3 text-sm font-semibold tracking-wide"
          >
            Explorar Biblioteca
            <ArrowRight class="h-4 w-4" />
          </RouterLink>
        </div>
      </div>
    </section>

    <!-- 2DA VISTA: TABLÓN DE ANUNCIOS DE LA HERMANDAD (EVENTOS + PETICIONES C.O.D. -50%, 24HS) -->
    <GuildBulletinBoard />

    <!-- RANKING DE MAZMORRAS POR TIEMPO -->
    <DungeonSpeedrunRanking />

    <!-- SHOWCASE PRINCIPAL: Lector de Grimorios + Crónicas de Hermandad -->
    <section class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 gap-8 xl:grid-cols-12">
        <!-- Columna Izquierda: Lector de Libros + Selector de Skin interactivo -->
        <div class="grimorio-panel rounded-2xl p-6 sm:p-8 xl:col-span-8">
          <div class="mb-6 flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-gold)] pb-4">
            <div>
              <h2 class="font-display text-2xl font-bold text-[#ebd074]">
                Lector de Grimorios
              </h2>
              <p class="mt-1 text-sm text-[#9da7c0]">
                Cada miembro elige la encuadernación de su libro y escribe las crónicas de su personaje.
              </p>
            </div>
            <RouterLink
              v-if="featuredBook"
              :to="`/libro/${featuredBook.id}`"
              class="text-xs font-semibold text-[#ebd074] transition hover:underline"
            >
              Leer libro completo →
            </RouterLink>
          </div>

          <div v-if="loading" class="py-16 text-center text-sm text-[#9da7c0]">
            Abriendo los archivos de la biblioteca…
          </div>

          <BookSpreadPreview
            v-else-if="featuredBook"
            :character="featuredBook"
            :chapters="featuredChapters"
            :active-skin="previewSkin"
            :show-skin-selector="false"
          >
            <template #footer-action>
              <RouterLink
                :to="`/libro/${featuredBook.id}`"
                class="hidden text-xs font-semibold text-[#ebd074] underline underline-offset-4 sm:inline"
              >
                Abrir tomo
              </RouterLink>
            </template>
          </BookSpreadPreview>
        </div>

        <!-- Columna Derecha: Crónicas de Hermandad (mismo diseño rico que /cronicas) -->
        <aside class="grimorio-panel flex flex-col justify-between rounded-2xl p-6 sm:p-7 xl:col-span-4">
          <div>
            <div class="border-b border-[var(--border-gold)] pb-4">
              <div class="flex items-center justify-between gap-2">
                <h2 class="font-display text-xl font-bold text-[#ebd074]">
                  Crónicas de Hermandad
                </h2>
                <span class="badge-spark inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-bold tracking-wider uppercase">
                  <span class="h-1.5 w-1.5 rounded-full bg-[#ff5cb8]" aria-hidden="true" />
                  En vivo
                </span>
              </div>
              <p class="mt-1 text-xs text-[#9da7c0]">
                Subidas de nivel, profesiones, equipo y eventos sincronizados desde Blizzard API (WoW Forever EU-RP).
              </p>
            </div>

            <!-- Filtros rápidos -->
            <div class="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filtrar crónicas">
              <button
                v-for="cat in LOG_CATEGORIES.slice(0, 4)"
                :key="cat.id"
                type="button"
                class="rounded-full px-3 py-1 text-xs font-semibold transition"
                :class="
                  activeLogCategory === cat.id
                    ? 'bg-[#d4af37] text-[#110d04]'
                    : 'border border-white/10 bg-[#0d1324] text-[#b7c0d8] hover:border-[#d4af37]/45'
                "
                @click="activeLogCategory = cat.id"
              >
                {{ cat.label }}
              </button>
            </div>

            <!-- Línea de tiempo de Crónicas -->
            <ol
              v-if="filteredLogs.length > 0"
              class="relative mt-5 space-y-3.5 border-l border-[#d4af37]/30 pl-4"
            >
              <li v-for="(log, idx) in filteredLogs" :key="log.id" class="relative">
                <span
                  class="absolute top-4 -left-[22px] h-2.5 w-2.5 rounded-full border-2 border-[#0c1120]"
                  :class="
                    idx === 0 && activeLogCategory === 'all'
                      ? 'bg-[#e80088] shadow-[0_0_10px_#e80088]'
                      : 'bg-[#d4af37]'
                  "
                  aria-hidden="true"
                />

                <article
                  class="rounded-xl border border-white/8 bg-[#0e1426]/85 p-3.5 transition hover:border-[#d4af37]/40"
                >
                  <div class="flex items-start justify-between gap-2">
                    <div class="flex min-w-0 items-center gap-2.5">
                      <img
                        v-if="log.author_avatar"
                        :src="log.author_avatar"
                        :alt="log.character_tag || log.author_name"
                        width="36"
                        height="36"
                        loading="lazy"
                        decoding="async"
                        class="h-9 w-9 shrink-0 rounded-full border border-[#d4af37]/45 bg-[#0a0f1e] object-cover"
                      />
                      <span
                        v-else
                        class="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/45 bg-[#19243d] font-display text-xs font-bold text-[#ebd074]"
                      >
                        {{ (log.character_tag || log.author_name).slice(0, 2).toUpperCase() }}
                      </span>

                      <div class="min-w-0">
                        <div class="flex flex-wrap items-center gap-1.5">
                          <RouterLink
                            v-if="log.character_tag"
                            :to="characterSheetPath(log.character_tag)"
                            class="truncate font-display text-sm font-bold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                          >
                            {{ log.character_tag }}
                          </RouterLink>
                          <span v-else class="truncate font-display text-sm font-bold text-[#f3ede0]">
                            {{ log.author_name }}
                          </span>
                          <span
                            class="rounded-full border border-[#d4af37]/35 bg-[#d4af37]/12 px-2 py-0.5 text-[10px] font-semibold text-[#ebd074]"
                          >
                            {{ getCategoryLabel(log.category) }}
                          </span>
                        </div>
                        <p class="mt-0.5 text-[11px] text-[#8d98b5]">
                          {{ formatRelativeDate(log.posted_at) }}
                        </p>
                      </div>
                    </div>
                  </div>

                  <div class="mt-3 space-y-2">
                    <div
                      v-for="(block, bIdx) in parseChronicleBlocks(log.content).slice(0, 3)"
                      :key="bIdx"
                      class="flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs leading-relaxed"
                      :class="
                        block.label
                          ? 'rounded-lg border border-white/8 bg-[#0b1020]/65 px-2.5 py-1.5 text-[#d7deee]'
                          : bIdx === 0
                            ? 'font-medium text-[#f3ede0]'
                            : 'text-[#c6cee2]'
                      "
                    >
                      <span
                        v-if="block.label"
                        class="mr-0.5 shrink-0 text-[10px] font-bold uppercase tracking-wider text-[#ebd074]"
                      >
                        {{ block.label }}
                      </span>

                      <span
                        v-if="block.professions?.length"
                        class="inline-flex flex-wrap items-center gap-1.5"
                      >
                        <template v-for="(prof, pIdx) in block.professions" :key="`${prof.id}-${pIdx}`">
                          <RouterLink
                            v-if="prof.guideId"
                            :to="`/profesiones?p=${prof.guideId}&from=${prof.currentSkill}`"
                            class="inline-flex items-center gap-1.5 rounded-md border border-[#d4af37]/30 bg-[#121a2f] px-2 py-0.5 text-[11px] font-semibold text-[#f3ede0] transition hover:border-[#ebd074]/70 hover:text-[#ebd074]"
                            :title="`Ver guía óptima de ${prof.name} desde nivel ${prof.currentSkill}`"
                          >
                            <img
                              :src="prof.icon"
                              alt=""
                              aria-hidden="true"
                              width="14"
                              height="14"
                              loading="lazy"
                              decoding="async"
                              class="h-3.5 w-3.5 shrink-0 rounded-xs border border-[#d4af37]/45 object-cover"
                            />
                            <span>{{ prof.text }}</span>
                          </RouterLink>
                          <span
                            v-else
                            class="inline-flex items-center gap-1.5 rounded-md border border-white/12 bg-[#121a2f] px-2 py-0.5 text-[11px] font-semibold text-[#f3ede0]"
                          >
                            <img
                              :src="prof.icon"
                              alt=""
                              aria-hidden="true"
                              width="14"
                              height="14"
                              loading="lazy"
                              decoding="async"
                              class="h-3.5 w-3.5 shrink-0 rounded-xs border border-[#d4af37]/45 object-cover"
                            />
                            <span>{{ prof.text }}</span>
                          </span>
                        </template>
                      </span>

                      <span v-else class="inline-flex flex-wrap items-center gap-1">
                        <template v-for="(seg, sIdx) in block.segments" :key="sIdx">
                          <a
                            v-if="seg.type === 'item'"
                            :href="seg.url"
                            target="_blank"
                            rel="noopener noreferrer"
                            class="inline-flex items-center rounded-md border px-1.5 py-0.5 text-[11px] font-semibold transition"
                            :class="wowQualityPillClass(seg.quality)"
                          >
                            {{ seg.name }}
                          </a>
                          <span
                            v-else-if="seg.text.replace(/^,\s*/, '').trim()"
                            class="whitespace-pre-line"
                          >
                            {{ block.hasItems ? seg.text.replace(/^,\s*/, '').trim() : seg.text }}
                          </span>
                        </template>
                      </span>
                    </div>
                  </div>
                </article>
              </li>
            </ol>

            <p v-else-if="!loading" class="mt-5 py-6 text-center text-xs text-[#9da7c0]">
              No hay crónicas en esta categoría todavía.
            </p>
          </div>

          <RouterLink
            to="/cronicas"
            class="btn-outline-gold mt-6 flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-semibold"
          >
            <ScrollText class="h-4 w-4" aria-hidden="true" />
            Ver todas las crónicas y filtros
          </RouterLink>
        </aside>
      </div>
    </section>

    <!-- ACCESOS RÁPIDOS: Galería Oficial y Addons CurseForge -->
    <section class="mx-auto max-w-7xl px-4 pb-8 sm:px-6 lg:px-8">
      <div class="grid grid-cols-1 gap-6 md:grid-cols-2">
        <RouterLink
          to="/galeria"
          class="grimorio-panel card-hover photo-zoom group relative overflow-hidden rounded-2xl"
        >
          <div class="grid grid-cols-1 sm:grid-cols-5">
            <div class="h-48 overflow-hidden sm:col-span-2 sm:h-full">
              <picture>
                <source srcset="/art/gallery-expedition.webp" type="image/webp" />
                <img
                  src="/art/gallery-expedition.jpg"
                  alt="Expedición oficial de Starbomb Guild"
                  width="480"
                  height="268"
                  loading="lazy"
                  decoding="async"
                  class="h-full w-full object-cover"
                />
              </picture>
            </div>
            <div class="flex flex-col justify-between gap-4 p-6 sm:col-span-3">
              <div>
                <span class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#ebd074] uppercase">
                  <ImageIcon class="h-3.5 w-3.5" />
                  Galería Oficial · Curada por Oficiales
                </span>
                <h3 class="mt-2 font-display text-xl font-bold text-[#f3ede0]">
                  Recuerdos de Campaña y Taberna
                </h3>
                <p class="mt-2 text-sm leading-relaxed text-[#9da7c0]">
                  Álbumes grupales y capturas históricas de la hermandad, separados de las fotos personales de cada libro.
                </p>
              </div>
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ebd074]">
                Abrir galería
                <ArrowRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </div>
        </RouterLink>

        <RouterLink
          to="/addons"
          class="grimorio-panel card-hover photo-zoom group relative overflow-hidden rounded-2xl"
        >
          <div class="grid grid-cols-1 sm:grid-cols-5">
            <div class="h-48 overflow-hidden sm:col-span-2 sm:h-full">
              <picture>
                <source srcset="/art/gallery-tavern.webp" type="image/webp" />
                <img
                  src="/art/gallery-tavern.jpg"
                  alt="Mesa de preparación con mapas y addons de rol"
                  width="480"
                  height="268"
                  loading="lazy"
                  decoding="async"
                  class="h-full w-full object-cover"
                />
              </picture>
            </div>
            <div class="flex flex-col justify-between gap-4 p-6 sm:col-span-3">
              <div>
                <span class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-wider text-[#ebd074] uppercase">
                  <Puzzle class="h-3.5 w-3.5" />
                  Pack WoW Forever · CurseForge
                </span>
                <h3 class="mt-2 font-display text-xl font-bold text-[#f3ede0]">
                  Addons Recomendados de la Guild
                </h3>
                <p class="mt-2 text-sm leading-relaxed text-[#9da7c0]">
                  AtlasLoot Forever, OpenMap, Leatrix Plus, DBM, Auctionator y más, organizados por prioridad con enlace directo a CurseForge.
                </p>
              </div>
              <span class="inline-flex items-center gap-1.5 text-xs font-semibold text-[#ebd074]">
                Ver lista de addons
                <ArrowRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-1" />
              </span>
            </div>
          </div>
        </RouterLink>
      </div>
    </section>
  </div>
</template>
