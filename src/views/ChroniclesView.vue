<script setup>
import { ref, onMounted, watch } from 'vue'
import { Search, RefreshCw, Radio, Filter, Hash, Users } from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import { LOG_CATEGORIES, formatRelativeDate, getCategoryLabel } from '@/lib/skins'
import { characterSheetPath, parseChronicleBlocks, wowQualityPillClass } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()

const logs = ref([])
const authors = ref([])
const discordConfigured = ref(false)
const blizzardConfigured = ref(false)
const channelName = ref('WoW Forever · EU-RP')
const lastSync = ref(null)

const loading = ref(true)
const syncing = ref(false)
const syncNotice = ref('')
const error = ref('')

const selectedCategory = ref('all')
const selectedAuthor = ref('')
const searchQuery = ref('')

async function loadLogs(force = false) {
  loading.value = true
  error.value = ''
  try {
    const params = new URLSearchParams()
    if (selectedCategory.value !== 'all') params.set('category', selectedCategory.value)
    if (selectedAuthor.value) params.set('author', selectedAuthor.value)
    if (searchQuery.value.trim()) params.set('q', searchQuery.value.trim())
    const qs = params.toString()
    const data = await apiFetch(`/api/discord-logs${qs ? `?${qs}` : ''}`, { force })
    logs.value = data.logs || []
    authors.value = data.authors || []
    discordConfigured.value = Boolean(data.discordConfigured)
    blizzardConfigured.value = Boolean(data.blizzardConfigured)
    channelName.value = data.channelName || 'WoW Forever · EU-RP'
    lastSync.value = data.lastSync || null
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function handleSync() {
  syncing.value = true
  syncNotice.value = ''
  error.value = ''
  try {
    const res = await apiFetch('/api/discord-logs/sync', { method: 'POST' })
    if (res.synced) {
      const parts = []
      if (res.blizzardSynced) {
        parts.push(
          `Blizzard API revisó ${res.profilesUpdated || 0} personajes (${res.count || 0} crónicas nuevas)`,
        )
      } else if (res.count > 0) {
        parts.push(`${res.count} registros sincronizados`)
      }
      syncNotice.value =
        parts.length > 0
          ? `Sincronización completada: ${parts.join(' · ')}.`
          : 'Sincronización completada sin novedades desde el último chequeo.'
      await loadLogs(true)
    } else {
      syncNotice.value = res.message || 'Sin integraciones configuradas todavía.'
    }
  } catch (err) {
    error.value = err.message
  } finally {
    syncing.value = false
  }
}

watch([selectedCategory, selectedAuthor], () => loadLogs())
onMounted(() => loadLogs())
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <!-- Header -->
    <div class="flex flex-col gap-4 border-b border-[var(--border-gold)] pb-6 lg:flex-row lg:items-end lg:justify-between">
      <div class="min-w-0 flex-1">
        <div class="flex flex-wrap items-center gap-2">
          <span class="text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
            Registro de Jugadores · Solo Lectura
          </span>
          <span class="badge-spark inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-semibold">
            <Hash class="h-3 w-3" />
            {{ channelName.replace(/^#/, '') }}
          </span>
        </div>
        <h1 class="mt-1.5 font-display text-3xl font-bold text-[#f3ede0] sm:text-4xl">
          Crónicas y Log de Discord
        </h1>
        <p class="mt-2 max-w-2xl text-sm text-[#9da7c0]">
          Registra automáticamente cada <strong class="text-[#f3ede0]">subida de nivel, avance de profesión, mejora de equipo e ingreso</strong> de la hermandad desde Blizzard API (cada 30 min) y sincroniza perfiles en
          <RouterLink to="/miembros" class="font-semibold text-[#ebd074] hover:underline">Miembros</RouterLink>.
        </p>
      </div>

      <div class="flex shrink-0 flex-wrap items-center gap-2.5 lg:justify-end">
        <span class="inline-flex items-center gap-2 rounded-full border border-white/10 bg-[#12192d] px-3.5 py-1.5 text-xs text-[#b7c0d8]">
          <Radio
            class="h-3.5 w-3.5"
            :class="blizzardConfigured || discordConfigured ? 'text-emerald-400' : 'text-[#ebd074]'"
          />
          {{
            blizzardConfigured
              ? `Blizzard API${lastSync ? ` · ${formatRelativeDate(lastSync)}` : ''}`
              : discordConfigured
                ? `Discord${lastSync ? ` · ${formatRelativeDate(lastSync)}` : ''}`
                : 'Modo vista previa'
          }}
        </span>

        <RouterLink
          to="/miembros"
          class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-4 py-2 text-xs font-semibold"
        >
          <Users class="h-3.5 w-3.5" />
          Ver Miembros
        </RouterLink>

        <button
          v-if="auth.isAdmin"
          type="button"
          :disabled="syncing"
          class="btn-gold inline-flex items-center gap-2 rounded-full px-4 py-2 text-xs disabled:opacity-60"
          @click="handleSync"
        >
          <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': syncing }" />
          {{ syncing ? 'Sincronizando…' : 'Sincronizar Crónicas' }}
        </button>
      </div>
    </div>

    <div
      v-if="syncNotice"
      role="status"
      class="mt-5 rounded-xl border border-[#d4af37]/40 bg-[#d4af37]/10 px-4 py-3 text-xs text-[#ebd074]"
    >
      {{ syncNotice }}
    </div>

    <div
      v-if="error"
      role="alert"
      class="mt-5 rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
    >
      {{ error }}
    </div>

    <!-- Barra de Filtros -->
    <div class="grimorio-panel mt-6 rounded-2xl p-4 sm:p-5">
      <div class="grid grid-cols-1 gap-3 md:grid-cols-12">
        <div class="relative md:col-span-4">
          <Search class="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-[#7f8aa8]" />
          <input
            v-model="searchQuery"
            type="search"
            name="query"
            aria-label="Buscar palabra clave, evento o personaje en Crónicas"
            placeholder="Buscar palabra clave, evento o personaje…"
            class="grimorio-input pl-10"
            @input="loadLogs()"
          />
        </div>

        <div class="md:col-span-3">
          <select v-model="selectedAuthor" aria-label="Filtrar por jugador o personaje" class="grimorio-input">
            <option value="">Todos los jugadores / PJs</option>
            <option v-for="author in authors" :key="author" :value="author">
              {{ author }}
            </option>
          </select>
        </div>

        <div class="flex flex-wrap items-center gap-1.5 md:col-span-5 md:justify-end">
          <button
            v-for="cat in LOG_CATEGORIES"
            :key="cat.id"
            type="button"
            class="rounded-full px-3 py-1.5 text-xs font-semibold transition"
            :class="
              selectedCategory === cat.id
                ? 'bg-[#d4af37] text-[#110d04]'
                : 'border border-white/10 bg-[#0b1020] text-[#b7c0d8] hover:border-[#d4af37]/45'
            "
            @click="selectedCategory = cat.id"
          >
            {{ cat.label }}
          </button>
        </div>
      </div>
    </div>

    <!-- Línea de Tiempo Visual -->
    <div v-if="loading" class="py-16 text-center text-sm text-[#9da7c0]">
      Consultando crónicas del canal…
    </div>

    <div
      v-else-if="logs.length === 0"
      class="grimorio-panel mt-8 rounded-2xl p-12 text-center"
    >
      <Filter class="mx-auto h-9 w-9 text-[#d4af37]/60" />
      <p class="mt-3 font-display text-lg text-[#ebd074]">Sin registros con esos filtros</p>
      <p class="mt-1 text-sm text-[#9da7c0]">Probá cambiar el personaje o la categoría seleccionada.</p>
    </div>

    <ol v-else class="relative mt-8 space-y-5 border-l border-[#d4af37]/30 pl-6 sm:pl-8">
      <li v-for="(log, index) in logs" :key="log.id" class="relative">
        <span
          class="absolute top-5 -left-[31px] h-3.5 w-3.5 rounded-full border-2 border-[#0c1120] sm:-left-[39px]"
          :class="index === 0 ? 'bg-[#e80088] shadow-[0_0_12px_#e80088]' : 'bg-[#d4af37]'"
          aria-hidden="true"
        />

        <article class="grimorio-panel card-hover rounded-2xl p-5 sm:p-6">
          <div class="flex flex-wrap items-start justify-between gap-3">
            <div class="flex items-center gap-3">
              <img
                v-if="log.author_avatar"
                :src="log.author_avatar"
                :alt="log.character_tag || log.author_name"
                width="40"
                height="40"
                loading="lazy"
                decoding="async"
                class="h-10 w-10 rounded-full border border-[#d4af37]/45 object-cover"
              />
              <div
                v-else
                class="flex h-10 w-10 items-center justify-center rounded-full border border-[#d4af37]/45 bg-[#19243d] font-display text-sm font-bold text-[#ebd074]"
              >
                {{ (log.character_tag || log.author_name).slice(0, 2).toUpperCase() }}
              </div>

              <div>
                <div class="flex flex-wrap items-center gap-2">
                  <h2 class="font-display text-base font-bold text-[#f3ede0]">
                    <RouterLink
                      v-if="log.character_tag"
                      :to="characterSheetPath(log.character_tag)"
                      class="transition hover:text-[#ebd074] hover:underline"
                    >
                      {{ log.character_tag }}
                    </RouterLink>
                    <template v-else>{{ log.author_name }}</template>
                  </h2>
                  <span
                    v-if="log.character_tag && log.character_tag !== log.author_name"
                    class="text-xs text-[#8d98b5]"
                  >
                    ({{ log.author_name }})
                  </span>
                  <span class="rounded-full border border-[#d4af37]/35 bg-[#d4af37]/12 px-2.5 py-0.5 text-[11px] font-semibold text-[#ebd074]">
                    {{ getCategoryLabel(log.category) }}
                  </span>
                </div>
                <p class="mt-0.5 text-xs text-[#808ba8]">
                  {{ log.channel_name }} · {{ formatRelativeDate(log.posted_at) }}
                </p>
              </div>
            </div>

            <time :datetime="log.posted_at" class="text-xs text-[#808ba8]">
              {{ new Date(log.posted_at).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }) }}
            </time>
          </div>

          <div class="mt-4 space-y-2.5">
            <div
              v-for="(block, bIdx) in parseChronicleBlocks(log.content)"
              :key="bIdx"
              class="flex flex-wrap items-center gap-x-2 gap-y-1.5 text-sm leading-relaxed sm:text-[15px]"
              :class="
                block.label
                  ? 'rounded-xl border border-white/8 bg-[#0b1020]/65 px-3.5 py-2 text-[#d7deee]'
                  : bIdx === 0
                    ? 'font-medium text-[#f3ede0]'
                    : 'text-[#d7deee]'
              "
            >
              <span
                v-if="block.label"
                class="mr-1 shrink-0 text-[11px] font-bold uppercase tracking-wider text-[#ebd074]"
              >
                {{ block.label }}
              </span>

              <span
                v-if="block.professions?.length"
                class="inline-flex flex-wrap items-center gap-2"
              >
                <template v-for="(prof, pIdx) in block.professions" :key="`${prof.id}-${pIdx}`">
                  <RouterLink
                    v-if="prof.guideId"
                    :to="`/profesiones?p=${prof.guideId}&from=${prof.currentSkill}`"
                    class="inline-flex items-center gap-1.5 rounded-lg border border-[#d4af37]/30 bg-[#121a2f] px-2.5 py-1 text-xs font-semibold text-[#f3ede0] transition hover:border-[#ebd074]/70 hover:text-[#ebd074] sm:text-[13px]"
                    :title="`Ver guía óptima de ${prof.name} desde nivel ${prof.currentSkill}`"
                  >
                    <img
                      :src="prof.icon"
                      :alt="prof.name"
                      width="18"
                      height="18"
                      loading="lazy"
                      class="h-4.5 w-4.5 shrink-0 rounded border border-[#d4af37]/45 object-cover"
                    />
                    <span>{{ prof.text }}</span>
                  </RouterLink>
                  <span
                    v-else
                    class="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-[#121a2f] px-2.5 py-1 text-xs font-semibold text-[#f3ede0] sm:text-[13px]"
                  >
                    <img
                      :src="prof.icon"
                      :alt="prof.name"
                      width="18"
                      height="18"
                      loading="lazy"
                      class="h-4.5 w-4.5 shrink-0 rounded border border-[#d4af37]/45 object-cover"
                    />
                    <span>{{ prof.text }}</span>
                  </span>
                </template>
              </span>

              <span v-else class="inline-flex flex-wrap items-center gap-1.5">
                <template v-for="(seg, sIdx) in block.segments" :key="sIdx">
                  <a
                    v-if="seg.type === 'item'"
                    :href="seg.url"
                    target="_blank"
                    rel="noopener noreferrer"
                    class="inline-flex items-center rounded-lg border px-2 py-0.5 text-xs font-semibold transition sm:text-[13px]"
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

          <!-- Adjuntos traídos desde Discord -->
          <div v-if="log.attachments?.length" class="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <a
              v-for="att in log.attachments"
              :key="att.url"
              :href="att.url"
              target="_blank"
              rel="noopener noreferrer"
              class="overflow-hidden rounded-xl border border-white/10"
            >
              <img
                v-if="att.contentType?.startsWith('image/')"
                :src="att.url"
                :alt="att.filename"
                class="max-h-64 w-full object-cover"
              />
              <span v-else class="block px-3 py-2 text-xs text-[#ebd074] underline">
                {{ att.filename }} ↗
              </span>
            </a>
          </div>
        </article>
      </li>
    </ol>
  </section>
</template>
