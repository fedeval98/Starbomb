<script setup>
import { ref, computed, onMounted } from 'vue'
import { Trophy, Timer, Swords, Users, ArrowRight, X } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { buildMentionIndex, parseBookMentions } from '@/lib/mentions'

const rankings = ref([])
const mentionDirectory = ref([])
const selectedDungeonId = ref('')
const loading = ref(true)
const previewRun = ref(null)

const activeDungeon = computed(() => {
  if (!rankings.value.length) return null
  return (
    rankings.value.find((d) => d.dungeon_id === selectedDungeonId.value) || rankings.value[0]
  )
})

const mentionIndex = computed(() => buildMentionIndex(mentionDirectory.value))

function partyTokens(text) {
  return parseBookMentions(String(text || ''), mentionIndex.value)
}

function rankBadgeClass(index) {
  if (index === 0) return 'border-[#facc15]/60 bg-[#facc15]/18 text-[#fde047]'
  if (index === 1) return 'border-slate-300/45 bg-slate-300/12 text-slate-200'
  if (index === 2) return 'border-amber-600/55 bg-amber-700/18 text-amber-300'
  return 'border-white/12 bg-white/5 text-[#9da7c0]'
}

function rankLabel(index) {
  if (index === 0) return '🥇 #1'
  if (index === 1) return '🥈 #2'
  if (index === 2) return '🥉 #3'
  return `#${index + 1}`
}

async function loadRanking() {
  loading.value = true
  try {
    const [rankData, mentionsRes] = await Promise.all([
      apiFetch('/api/dungeons/ranking'),
      apiFetch('/api/mentions').catch(() => ({ directory: [] })),
    ])
    rankings.value = Array.isArray(rankData?.rankings) ? rankData.rankings : []
    mentionDirectory.value = mentionsRes?.directory || []
    if (rankings.value.length > 0 && !selectedDungeonId.value) {
      selectedDungeonId.value = rankings.value[0].dungeon_id
    }
  } catch {
    rankings.value = []
  } finally {
    loading.value = false
  }
}

onMounted(loadRanking)
</script>

<template>
  <section
    id="ranking-mazmorras"
    aria-label="Ranking de velocidad en mazmorras"
    class="mx-auto max-w-7xl px-4 pt-2 pb-8 sm:px-6 lg:px-8"
  >
    <div class="grimorio-panel rounded-2xl p-6 sm:p-8">
      <!-- Header -->
      <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-4">
        <div>
          <div class="flex flex-wrap items-center gap-2">
            <span class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
              <Trophy class="h-3.5 w-3.5" aria-hidden="true" />
              Salón de Velocidad
            </span>
          </div>
          <h2 class="mt-1 font-display text-2xl font-bold text-[#f3ede0]">
            Ranking de Mazmorras de la Hermandad
          </h2>
          <p class="mt-1 text-sm text-[#9da7c0]">
            Los equipos más rápidos de Starbomb por cada calabozo. Subí tu captura en modo
            <strong class="text-[#ebd074]">Calabozo</strong> desde la Galería para entrar al tablero.
          </p>
        </div>

        <RouterLink
          to="/galeria"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
        >
          Registrar tiempo en Galería
          <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
        </RouterLink>
      </div>

      <!-- Loading -->
      <div v-if="loading" class="py-10 text-center text-sm text-[#9da7c0]">
        Cargando tiempos de mazmorras…
      </div>

      <!-- Estado vacío -->
      <div
        v-else-if="rankings.length === 0"
        class="mt-6 rounded-xl border border-dashed border-white/15 bg-[#0b1020]/55 px-6 py-10 text-center"
      >
        <Swords class="mx-auto h-8 w-8 text-[#d4af37]/70" aria-hidden="true" />
        <p class="mt-3 font-display text-base font-bold text-[#f3ede0]">
          Todavía no hay récords de calabozos registrados
        </p>
        <p class="mx-auto mt-1 max-w-md text-xs text-[#9da7c0]">
          ¡Sé el primer equipo en marcar un tiempo! Entrá a la Galería, elegí <strong class="text-[#ebd074]">Calabozo</strong>, cargá el tiempo, etiquetá a tu grupo con <code class="text-[#ebd074]">@</code> y subí la captura final.
        </p>
        <RouterLink
          to="/galeria"
          class="btn-gold mt-4 inline-flex items-center gap-1.5 rounded-full px-5 py-2 text-xs"
        >
          Subir primer récord
          <ArrowRight class="h-3.5 w-3.5" aria-hidden="true" />
        </RouterLink>
      </div>

      <!-- Selector por Mazmorra + Tabla de Tiempos -->
      <div v-else class="mt-5 space-y-5">
        <div
          class="flex flex-wrap gap-2"
          role="tablist"
          aria-label="Filtrar ranking por mazmorra"
        >
          <button
            v-for="dung in rankings"
            :key="dung.dungeon_id"
            type="button"
            role="tab"
            :aria-selected="activeDungeon?.dungeon_id === dung.dungeon_id"
            class="inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-semibold transition"
            :class="
              activeDungeon?.dungeon_id === dung.dungeon_id
                ? 'border-[#ebd074] bg-[#d4af37]/18 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
                : 'border-white/10 bg-[#0b1020]/80 text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
            "
            @click="selectedDungeonId = dung.dungeon_id"
          >
            <Swords class="h-3.5 w-3.5 shrink-0 text-[#ebd074]" aria-hidden="true" />
            <span>{{ dung.dungeon_name }}</span>
            <span class="rounded-md bg-black/35 px-1.5 py-0.5 font-mono text-[10px] text-[#ebd074] tabular-nums">
              {{ dung.best_time_label }}
            </span>
          </button>
        </div>

        <div v-if="activeDungeon" class="space-y-2.5">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs text-[#9da7c0]">
            <span>
              Mostrando <strong class="text-[#ebd074]">{{ activeDungeon.runs.length }}</strong>
              {{ activeDungeon.runs.length === 1 ? 'equipo registrado' : 'equipos registrados' }} en
              <strong class="text-[#f3ede0]">{{ activeDungeon.dungeon_name }}</strong>
            </span>
            <span class="text-[11px] text-[#7e89a6]">Ordenado del tiempo más rápido al más lento</span>
          </div>

          <ol class="space-y-2.5">
            <li
              v-for="(run, idx) in activeDungeon.runs"
              :key="run.id"
              class="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#0b1020]/80 p-3.5 transition hover:border-[#d4af37]/40 sm:flex-row sm:items-center"
            >
              <div class="flex min-w-0 flex-1 items-start gap-3">
                <!-- Posición -->
                <span
                  class="mt-0.5 inline-flex shrink-0 items-center justify-center rounded-lg border px-2.5 py-1 font-mono text-xs font-bold tabular-nums"
                  :class="rankBadgeClass(idx)"
                >
                  {{ rankLabel(idx) }}
                </span>

                <div class="min-w-0 flex-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="inline-flex items-center gap-1 rounded-md border border-[#d4af37]/35 bg-[#d4af37]/12 px-2 py-0.5 font-mono text-sm font-bold text-[#f7e29c] tabular-nums">
                      <Timer class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                      {{ run.clear_time_label }}
                    </span>
                    <span class="font-display text-sm font-bold text-[#f3ede0]">
                      {{ run.title }}
                    </span>
                    <span v-if="run.event_date" class="text-[11px] text-[#7e89a6] tabular-nums">
                      · {{ run.event_date }}
                    </span>
                  </div>

                  <!-- Integrantes del equipo -->
                  <div
                    v-if="run.party_members_text"
                    class="mt-1.5 flex flex-wrap items-center gap-1 text-xs text-[#c9d1e4]"
                  >
                    <Users class="mr-0.5 h-3.5 w-3.5 shrink-0 text-[#9da7c0]" aria-hidden="true" />
                    <template v-for="(tok, tIdx) in partyTokens(run.party_members_text)" :key="tIdx">
                      <RouterLink
                        v-if="tok.type === 'mention' && tok.target?.to"
                        :to="tok.target.to"
                        class="rounded bg-[#d4af37]/15 px-1.5 py-0.5 font-semibold text-[#f7e29c] transition hover:bg-[#d4af37]/30 hover:underline"
                      >
                        {{ tok.raw }}
                      </RouterLink>
                      <span v-else>{{ tok.text }}</span>
                    </template>
                  </div>

                  <p v-if="run.description" class="mt-1 line-clamp-2 text-xs text-[#9da7c0]">
                    {{ run.description }}
                  </p>
                </div>
              </div>

              <!-- Miniatura clickeable -->
              <button
                v-if="run.image_url"
                type="button"
                class="group relative h-16 w-28 shrink-0 overflow-hidden rounded-lg border border-white/15 bg-black/40 transition hover:border-[#ebd074]"
                :aria-label="`Ver captura de ${run.title}`"
                title="Ver captura del calabozo"
                @click="previewRun = { ...run, dungeon_name: activeDungeon.dungeon_name }"
              >
                <img
                  :src="run.image_url"
                  :alt="run.title"
                  loading="lazy"
                  decoding="async"
                  class="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                />
              </button>
            </li>
          </ol>
        </div>
      </div>
    </div>

    <!-- Lightbox rápido para ver la captura de prueba del run -->
    <div
      v-if="previewRun"
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label="Captura del calabozo"
      @click.self="previewRun = null"
    >
      <button
        type="button"
        class="fixed top-5 right-5 rounded-full border border-white/20 bg-black/60 p-2 text-white hover:border-[#ebd074]"
        aria-label="Cerrar captura"
        @click="previewRun = null"
      >
        <X class="h-5 w-5" aria-hidden="true" />
      </button>
      <div class="max-w-4xl space-y-3 text-center">
        <img
          :src="previewRun.image_url"
          :alt="previewRun.title"
          class="mx-auto max-h-[72vh] rounded-xl border border-[#d4af37]/40 object-contain"
        />
        <div class="px-2">
          <p class="text-xs font-semibold uppercase tracking-wider text-[#d4af37]">
            {{ previewRun.dungeon_name }} · ⏱ {{ previewRun.clear_time_label }} · {{ previewRun.event_date }}
          </p>
          <p class="mt-1 font-display text-lg font-bold text-[#ebd074]">{{ previewRun.title }}</p>
          <p v-if="previewRun.party_members_text" class="mt-1 text-xs text-[#f3ede0]">
            Equipo: {{ previewRun.party_members_text }}
          </p>
          <p v-if="previewRun.description" class="mt-1 text-xs text-[#c9d1e4]">
            {{ previewRun.description }}
          </p>
        </div>
      </div>
    </div>
  </section>
</template>
