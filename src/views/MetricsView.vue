<script setup>
import { ref, computed, onMounted } from 'vue'
import {
  Lock,
  Unlock,
  Eye,
  EyeOff,
  RefreshCw,
  BarChart3,
  Users,
  Globe,
  Monitor,
  Smartphone,
  Tablet,
  BookOpen,
  Calendar,
  Image as ImageIcon,
  Shield,
  Activity,
  Search,
  LogOut,
  KeyRound,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'

const statusLoading = ref(true)
const configured = ref(true)
const authorized = ref(false)
const canConfigure = ref(false)
const passwordSource = ref('none')

const passwordInput = ref('')
const setupPassword = ref('')
const setupPasswordConfirm = ref('')
const showPassword = ref(false)
const authSubmitting = ref(false)
const authError = ref('')

const selectedDays = ref(30)
const loadingData = ref(false)
const loadError = ref('')
const overview = ref(null)
const userSearch = ref('')
const hoveredDay = ref(null)

const ROUTE_LABELS = {
  '/': 'Inicio (Home)',
  '/biblioteca': 'Biblioteca de Grimorios',
  '/miembros': 'Miembros y Armería',
  '/logros': 'Salón de Logros',
  '/cronicas': 'Crónicas de Discord',
  '/galeria': 'Galería y Calabozos',
  '/profesiones': 'Guías de Profesiones',
  '/addons': 'Addons Recomendados',
  '/mi-cuenta': 'Mi Cuenta',
  '/acceso': 'Acceso / Login',
}

function formatRouteLabel(path) {
  if (ROUTE_LABELS[path]) return ROUTE_LABELS[path]
  if (path.startsWith('/libro/')) return `Libro (${path.slice(7)})`
  if (path.startsWith('/personaje/')) return `Armería (${decodeURIComponent(path.slice(11))})`
  return path
}

function formatDateShort(isoDate) {
  if (!isoDate) return '—'
  const parts = String(isoDate).slice(0, 10).split('-')
  if (parts.length !== 3) return isoDate
  return `${parts[2]}/${parts[1]}`
}

function formatDateTime(iso) {
  if (!iso) return 'Sin actividad registrada'
  try {
    const normalized = iso.includes('T') ? iso : `${iso.replace(' ', 'T')}Z`
    return new Date(normalized).toLocaleString('es-AR', {
      day: '2-digit',
      month: '2-digit',
      year: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
    })
  } catch {
    return iso
  }
}

function roleLabel(role) {
  if (role === 'admin') return 'Oficial / Admin'
  if (role === 'member') return 'Miembro'
  return 'Pendiente'
}

function roleBadgeClass(role) {
  if (role === 'admin') return 'border-[#ebd074]/50 bg-[#d4af37]/15 text-[#f7e29c]'
  if (role === 'member') return 'border-emerald-400/35 bg-emerald-500/12 text-emerald-200'
  return 'border-amber-400/35 bg-amber-500/12 text-amber-200'
}

function deviceLabel(type) {
  if (type === 'mobile') return 'Móvil'
  if (type === 'tablet') return 'Tablet'
  return 'Escritorio'
}

const maxDailyViews = computed(() => {
  const list = overview.value?.daily || []
  const max = list.reduce((acc, d) => Math.max(acc, d.views || 0), 0)
  return Math.max(max, 1)
})

const maxTopPathViews = computed(() => {
  const list = overview.value?.top_paths || []
  return Math.max(list[0]?.views || 1, 1)
})

const totalDeviceViews = computed(() => {
  const list = overview.value?.devices || []
  return Math.max(
    list.reduce((acc, d) => acc + (d.views || 0), 0),
    1,
  )
})

const loggedTrafficPct = computed(() => {
  const t = overview.value?.traffic
  if (!t || !t.period_views) return 0
  return Math.round((t.logged_views / t.period_views) * 100)
})

const filteredUsers = computed(() => {
  const list = overview.value?.users_activity || []
  const q = userSearch.value.trim().toLowerCase()
  if (!q) return list
  return list.filter(
    (u) =>
      String(u.display_name || '')
        .toLowerCase()
        .includes(q) ||
      roleLabel(u.role).toLowerCase().includes(q),
  )
})

async function checkStatus() {
  statusLoading.value = true
  authError.value = ''
  try {
    const res = await apiFetch('/api/metrics/status', { force: true })
    configured.value = Boolean(res?.configured)
    authorized.value = Boolean(res?.authorized)
    canConfigure.value = Boolean(res?.canConfigure)
    passwordSource.value = res?.source || 'none'
    if (authorized.value) {
      await loadOverview()
    }
  } catch (err) {
    authError.value = err.message || 'No se pudo consultar el estado del panel.'
  } finally {
    statusLoading.value = false
  }
}

async function handleUnlock() {
  if (!passwordInput.value.trim()) {
    authError.value = 'Ingresá la contraseña.'
    return
  }
  authSubmitting.value = true
  authError.value = ''
  try {
    await apiFetch('/api/metrics/auth', {
      method: 'POST',
      body: { password: passwordInput.value },
    })
    passwordInput.value = ''
    authorized.value = true
    await loadOverview()
  } catch (err) {
    authError.value = err.message || 'Contraseña incorrecta.'
  } finally {
    authSubmitting.value = false
  }
}

async function handleInitialSetup() {
  authError.value = ''
  if (setupPassword.value.trim().length < 6) {
    authError.value = 'La contraseña debe tener al menos 6 caracteres.'
    return
  }
  if (setupPassword.value !== setupPasswordConfirm.value) {
    authError.value = 'Las contraseñas no coinciden.'
    return
  }
  authSubmitting.value = true
  try {
    await apiFetch('/api/metrics/setup', {
      method: 'POST',
      body: { password: setupPassword.value.trim() },
    })
    setupPassword.value = ''
    setupPasswordConfirm.value = ''
    configured.value = true
    authorized.value = true
    passwordSource.value = 'db'
    await loadOverview()
  } catch (err) {
    authError.value = err.message || 'No se pudo guardar la contraseña.'
  } finally {
    authSubmitting.value = false
  }
}

async function handleLock() {
  try {
    await apiFetch('/api/metrics/logout', { method: 'POST' })
  } catch {
    // Ignorar error de logout
  }
  authorized.value = false
  overview.value = null
}

async function loadOverview() {
  loadingData.value = true
  loadError.value = ''
  try {
    overview.value = await apiFetch(`/api/metrics/overview?days=${selectedDays.value}`, {
      force: true,
    })
  } catch (err) {
    if (err.status === 401) {
      authorized.value = false
      overview.value = null
    } else {
      loadError.value = err.message || 'Error al cargar las métricas.'
    }
  } finally {
    loadingData.value = false
  }
}

function changeDays(nextDays) {
  if (selectedDays.value === nextDays) return
  selectedDays.value = nextDays
  loadOverview()
}

onMounted(checkStatus)
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-10 sm:px-6 lg:px-8">
    <!-- Estado inicial cargando -->
    <div
      v-if="statusLoading"
      class="flex min-h-[380px] items-center justify-center text-sm text-[#9da7c0]"
    >
      Verificando acceso al panel de métricas…
    </div>

    <!-- Pantalla de configuración inicial (si aún no hay password definida) -->
    <div
      v-else-if="!configured"
      class="mx-auto mt-8 max-w-md rounded-2xl border border-[var(--border-gold)] bg-[#0f162a]/92 p-7 shadow-2xl"
    >
      <div class="flex items-center gap-3">
        <span class="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#ebd074]/40 bg-[#d4af37]/15 text-[#ebd074]">
          <KeyRound class="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 class="font-display text-xl font-bold text-[#f3ede0]">Configurar /metrics</h1>
          <p class="text-xs text-[#9da7c0]">Primera activación del panel privado</p>
        </div>
      </div>

      <p
        v-if="authError"
        role="alert"
        class="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
      >
        {{ authError }}
      </p>

      <form v-if="canConfigure" class="mt-5 space-y-4" @submit.prevent="handleInitialSetup">
        <p class="text-xs leading-relaxed text-[#b7c0d8]">
          Definí la contraseña de acceso para <code class="text-[#ebd074]">/metrics</code>. Se guarda
          cifrada con PBKDF2 en la base de datos (también podés sobreescribirla con el secreto
          <code class="text-[#ebd074]">METRICS_PASSWORD</code> en Cloudflare).
        </p>
        <div>
          <label for="setup-pass" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
            Nueva contraseña (mín. 6 caracteres)
          </label>
          <input
            id="setup-pass"
            v-model="setupPassword"
            :type="showPassword ? 'text' : 'password'"
            required
            minlength="6"
            autocomplete="new-password"
            class="grimorio-input"
            placeholder="••••••••"
          />
        </div>
        <div>
          <label for="setup-pass-confirm" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
            Repetir contraseña
          </label>
          <input
            id="setup-pass-confirm"
            v-model="setupPasswordConfirm"
            :type="showPassword ? 'text' : 'password'"
            required
            minlength="6"
            autocomplete="new-password"
            class="grimorio-input"
            placeholder="••••••••"
          />
        </div>
        <button
          type="submit"
          :disabled="authSubmitting"
          class="btn-gold inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
        >
          <Unlock class="h-4 w-4" aria-hidden="true" />
          {{ authSubmitting ? 'Guardando…' : 'Guardar contraseña y abrir panel' }}
        </button>
      </form>

      <div v-else class="mt-5 space-y-3 text-xs leading-relaxed text-[#b7c0d8]">
        <p>
          Todavía no se definió la contraseña para <code class="text-[#ebd074]">/metrics</code>.
        </p>
        <p>
          Iniciá sesión con una cuenta de <strong class="text-[#ebd074]">Administrador</strong> para
          definirla desde acá, o configurá la variable secreta
          <code class="text-[#ebd074]">METRICS_PASSWORD</code> en el Worker.
        </p>
        <RouterLink
          to="/acceso"
          class="btn-outline-gold mt-2 inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
        >
          Ir a iniciar sesión
        </RouterLink>
      </div>
    </div>

    <!-- Pantalla de bloqueo con contraseña -->
    <div
      v-else-if="!authorized"
      class="mx-auto mt-10 max-w-md rounded-2xl border border-[var(--border-gold)] bg-[#0f162a]/92 p-7 shadow-2xl"
    >
      <div class="flex items-center gap-3">
        <span class="inline-flex h-11 w-11 items-center justify-center rounded-xl border border-[#ebd074]/40 bg-[#d4af37]/15 text-[#ebd074]">
          <Lock class="h-5 w-5" aria-hidden="true" />
        </span>
        <div>
          <h1 class="font-display text-xl font-bold text-[#f3ede0]">Panel de Métricas</h1>
          <p class="text-xs text-[#9da7c0]">Canal privado de analítica · Starbomb Guild</p>
        </div>
      </div>

      <p
        v-if="authError"
        role="alert"
        class="mt-4 rounded-xl border border-rose-500/40 bg-rose-500/12 px-3.5 py-2.5 text-xs text-rose-200"
      >
        {{ authError }}
      </p>

      <form class="mt-5 space-y-4" @submit.prevent="handleUnlock">
        <div>
          <label for="metrics-pass" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
            Contraseña de acceso
          </label>
          <div class="relative">
            <input
              id="metrics-pass"
              v-model="passwordInput"
              :type="showPassword ? 'text' : 'password'"
              required
              autocomplete="current-password"
              class="grimorio-input pr-10"
              placeholder="Ingresá la clave del panel"
            />
            <button
              type="button"
              class="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-1 text-[#9da7c0] hover:text-[#f3ede0]"
              :aria-label="showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'"
              @click="showPassword = !showPassword"
            >
              <EyeOff v-if="showPassword" class="h-4 w-4" aria-hidden="true" />
              <Eye v-else class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </div>

        <button
          type="submit"
          :disabled="authSubmitting"
          class="btn-gold inline-flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-bold disabled:opacity-50"
        >
          <Unlock class="h-4 w-4" aria-hidden="true" />
          {{ authSubmitting ? 'Verificando…' : 'Desbloquear métricas' }}
        </button>
      </form>
    </div>

    <!-- DASHBOARD DE MÉTRICAS -->
    <div v-else class="space-y-6">
      <!-- Encabezado -->
      <div class="flex flex-wrap items-end justify-between gap-4 border-b border-[var(--border-gold)] pb-5">
        <div>
          <span class="inline-flex items-center gap-1.5 text-xs font-semibold tracking-[0.18em] text-[#ebd074] uppercase">
            <BarChart3 class="h-3.5 w-3.5" aria-hidden="true" />
            Telemetría y Analítica · Canal Privado
          </span>
          <h1 class="mt-1 font-display text-3xl font-bold text-[#f3ede0]">
            Métricas de Starbomb
          </h1>
          <p v-if="overview?.generated_at" class="mt-1 text-xs text-[#9da7c0]">
            Actualizado: {{ formatDateTime(overview.generated_at) }} · Clave activa por
            {{ passwordSource === 'env' ? 'secreto de entorno' : 'base de datos' }}
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2">
          <!-- Rango de días -->
          <div class="inline-flex rounded-xl border border-white/10 bg-[#0b1020]/85 p-1" role="tablist">
            <button
              v-for="d in [7, 30, 90]"
              :key="d"
              type="button"
              role="tab"
              :aria-selected="selectedDays === d"
              class="rounded-lg px-3 py-1.5 text-xs font-bold transition"
              :class="
                selectedDays === d
                  ? 'bg-[#d4af37]/25 text-[#f7e29c]'
                  : 'text-[#9da7c0] hover:text-white'
              "
              @click="changeDays(d)"
            >
              {{ d }}d
            </button>
          </div>

          <button
            type="button"
            :disabled="loadingData"
            class="btn-outline-gold inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-semibold disabled:opacity-50"
            @click="loadOverview"
          >
            <RefreshCw class="h-3.5 w-3.5" :class="loadingData ? 'animate-spin' : ''" aria-hidden="true" />
            Actualizar
          </button>

          <button
            type="button"
            class="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3.5 py-2 text-xs font-semibold text-rose-200 transition hover:bg-rose-500/20"
            @click="handleLock"
          >
            <LogOut class="h-3.5 w-3.5" aria-hidden="true" />
            Bloquear
          </button>
        </div>
      </div>

      <p
        v-if="loadError"
        role="alert"
        class="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
      >
        {{ loadError }}
      </p>

      <div
        v-if="loadingData && !overview"
        class="flex min-h-[320px] items-center justify-center text-sm text-[#9da7c0]"
      >
        Cargando métricas de tráfico y usuarios…
      </div>

      <template v-else-if="overview">
        <!-- Fila 1: KPIs principales -->
        <div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <article class="grimorio-panel rounded-2xl p-5">
            <div class="flex items-center justify-between text-xs text-[#9da7c0]">
              <span>Accesos ({{ overview.days }}d)</span>
              <Activity class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            </div>
            <p class="mt-2 font-display text-3xl font-bold text-[#f3ede0] tabular-nums">
              {{ overview.traffic.period_views.toLocaleString('es-AR') }}
            </p>
            <p class="mt-1.5 text-[11px] text-[#808ba8] tabular-nums">
              Hoy: <strong class="text-[#ebd074]">{{ overview.traffic.today_views }}</strong> ·
              24h: <strong class="text-[#c9d1e4]">{{ overview.traffic.last_24h_views }}</strong> ·
              Total: {{ overview.traffic.all_time_views }}
            </p>
          </article>

          <article class="grimorio-panel rounded-2xl p-5">
            <div class="flex items-center justify-between text-xs text-[#9da7c0]">
              <span>Visitantes únicos ({{ overview.days }}d)</span>
              <Globe class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            </div>
            <p class="mt-2 font-display text-3xl font-bold text-[#f3ede0] tabular-nums">
              {{ overview.traffic.period_uniques.toLocaleString('es-AR') }}
            </p>
            <p class="mt-1.5 text-[11px] text-[#808ba8] tabular-nums">
              Hoy: <strong class="text-[#ebd074]">{{ overview.traffic.today_uniques }}</strong> ·
              Últ. 24h: <strong class="text-[#c9d1e4]">{{ overview.traffic.last_24h_uniques }}</strong>
            </p>
          </article>

          <article class="grimorio-panel rounded-2xl p-5">
            <div class="flex items-center justify-between text-xs text-[#9da7c0]">
              <span>Usuarios activos ({{ overview.days }}d)</span>
              <Users class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            </div>
            <p class="mt-2 font-display text-3xl font-bold text-[#f3ede0] tabular-nums">
              {{ overview.traffic.active_users.toLocaleString('es-AR') }}
            </p>
            <p class="mt-1.5 text-[11px] text-[#808ba8] tabular-nums">
              Tráfico logueado: <strong class="text-emerald-300">{{ loggedTrafficPct }}%</strong> ·
              Invitados: {{ overview.traffic.guest_views }}
            </p>
          </article>

          <article class="grimorio-panel rounded-2xl p-5">
            <div class="flex items-center justify-between text-xs text-[#9da7c0]">
              <span>Cuentas registradas</span>
              <Shield class="h-4 w-4 text-[#ebd074]" aria-hidden="true" />
            </div>
            <p class="mt-2 font-display text-3xl font-bold text-[#f3ede0] tabular-nums">
              {{ overview.guild.users.total.toLocaleString('es-AR') }}
            </p>
            <p class="mt-1.5 text-[11px] text-[#808ba8] tabular-nums">
              <strong class="text-emerald-300">{{ overview.guild.users.member }}</strong> miembros ·
              <strong class="text-[#ebd074]">{{ overview.guild.users.admin }}</strong> admins ·
              <strong class="text-amber-300">{{ overview.guild.users.pending }}</strong> pend. ·
              {{ overview.guild.active_sessions }} ses. activas
            </p>
          </article>
        </div>

        <!-- Fila 2: Gráfico de barras diario -->
        <div class="grimorio-panel rounded-2xl p-6">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 class="font-display text-lg font-bold text-[#f3ede0]">
                Evolución diaria de accesos ({{ overview.days }} días)
              </h2>
              <p class="text-xs text-[#9da7c0]">
                Pasá el cursor sobre cualquier barra para ver accesos totales, visitantes únicos y sesiones logueadas.
              </p>
            </div>
            <div
              v-if="hoveredDay"
              class="rounded-xl border border-[#ebd074]/40 bg-[#0b1020]/90 px-3 py-1.5 text-xs text-[#f3ede0] tabular-nums"
            >
              <strong class="text-[#ebd074]">{{ formatDateShort(hoveredDay.day) }}</strong> ·
              {{ hoveredDay.views }} accesos · {{ hoveredDay.uniques }} únicos ·
              {{ hoveredDay.logged_views }} logueados
            </div>
          </div>

          <div class="mt-5 flex h-44 items-end gap-1 overflow-x-auto pb-1">
            <div
              v-for="point in overview.daily"
              :key="point.day"
              class="group flex h-full min-w-[8px] flex-1 flex-col items-center justify-end"
              @mouseenter="hoveredDay = point"
              @mouseleave="hoveredDay = null"
            >
              <div class="relative flex h-full w-full items-end justify-center">
                <div
                  class="w-full max-w-[26px] rounded-t-md bg-gradient-to-t from-[#d4af37]/65 to-[#f7e29c]/90 transition-all group-hover:from-[#d4af37] group-hover:to-[#fff0b3]"
                  :style="{
                    height: `${point.views > 0 ? Math.max(Math.round((point.views / maxDailyViews) * 100), 5) : 2}%`,
                    opacity: point.views > 0 ? 1 : 0.18,
                  }"
                  :title="`${point.day}: ${point.views} accesos (${point.uniques} únicos)`"
                />
              </div>
            </div>
          </div>
          <div class="mt-2 flex justify-between text-[10px] text-[#7e89a6] tabular-nums">
            <span>{{ formatDateShort(overview.daily[0]?.day) }}</span>
            <span>{{ formatDateShort(overview.daily[Math.floor(overview.daily.length / 2)]?.day) }}</span>
            <span>{{ formatDateShort(overview.daily[overview.daily.length - 1]?.day) }}</span>
          </div>
        </div>

        <!-- Fila 3: Top Páginas + Dispositivos / Países / Referrers -->
        <div class="grid grid-cols-1 gap-6 lg:grid-cols-2">
          <!-- Top rutas -->
          <div class="grimorio-panel rounded-2xl p-6">
            <h2 class="font-display text-lg font-bold text-[#f3ede0]">
              Secciones más visitadas
            </h2>
            <p class="mt-0.5 text-xs text-[#9da7c0]">
              Rutas con más tráfico en los últimos {{ overview.days }} días.
            </p>

            <div
              v-if="overview.top_paths.length === 0"
              class="mt-6 rounded-xl border border-dashed border-white/15 p-6 text-center text-xs text-[#9da7c0]"
            >
              Todavía no hay visitas registradas en este período. A medida que los miembros naveguen la web, aparecerán acá en tiempo real.
            </div>

            <ul v-else class="mt-4 space-y-2.5">
              <li v-for="row in overview.top_paths" :key="row.path" class="space-y-1">
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="truncate font-medium text-[#f3ede0]" :title="row.path">
                    {{ formatRouteLabel(row.path) }}
                  </span>
                  <span class="shrink-0 font-mono text-[11px] text-[#ebd074] tabular-nums">
                    {{ row.views }} <span class="text-[#7e89a6]">({{ row.uniques }} ún.)</span>
                  </span>
                </div>
                <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                  <div
                    class="h-full rounded-full bg-gradient-to-r from-[#d4af37] to-[#f7e29c]"
                    :style="{ width: `${Math.max(Math.round((row.views / maxTopPathViews) * 100), 3)}%` }"
                  />
                </div>
              </li>
            </ul>
          </div>

          <!-- Dispositivos, países y fuentes -->
          <div class="space-y-6">
            <div class="grimorio-panel rounded-2xl p-6">
              <h2 class="font-display text-lg font-bold text-[#f3ede0]">Dispositivos</h2>
              <div v-if="overview.devices.length === 0" class="mt-3 text-xs text-[#9da7c0]">
                Sin datos en este período.
              </div>
              <div v-else class="mt-4 space-y-3">
                <div v-for="dev in overview.devices" :key="dev.device_type" class="space-y-1">
                  <div class="flex items-center justify-between text-xs">
                    <span class="inline-flex items-center gap-1.5 font-medium text-[#f3ede0]">
                      <Smartphone v-if="dev.device_type === 'mobile'" class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                      <Tablet v-else-if="dev.device_type === 'tablet'" class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                      <Monitor v-else class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                      {{ deviceLabel(dev.device_type) }}
                    </span>
                    <span class="font-mono text-[11px] text-[#c9d1e4] tabular-nums">
                      {{ dev.views }} ({{ Math.round((dev.views / totalDeviceViews) * 100) }}%)
                    </span>
                  </div>
                  <div class="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
                    <div
                      class="h-full rounded-full bg-[#ebd074]"
                      :style="{ width: `${Math.round((dev.views / totalDeviceViews) * 100)}%` }"
                    />
                  </div>
                </div>
              </div>
            </div>

            <div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div class="grimorio-panel rounded-2xl p-5">
                <h3 class="font-display text-sm font-bold text-[#ebd074]">Top Países</h3>
                <ul v-if="overview.countries.length" class="mt-3 space-y-1.5 text-xs">
                  <li
                    v-for="c in overview.countries"
                    :key="c.country"
                    class="flex items-center justify-between text-[#c9d1e4]"
                  >
                    <span>{{ c.country }}</span>
                    <span class="font-mono text-[#ebd074] tabular-nums">{{ c.views }}</span>
                  </li>
                </ul>
                <p v-else class="mt-3 text-xs text-[#7e89a6]">Sin datos aún.</p>
              </div>

              <div class="grimorio-panel rounded-2xl p-5">
                <h3 class="font-display text-sm font-bold text-[#ebd074]">Origen / Referrers</h3>
                <ul v-if="overview.referrers.length" class="mt-3 space-y-1.5 text-xs">
                  <li
                    v-for="r in overview.referrers"
                    :key="r.referrer"
                    class="flex items-center justify-between gap-2 text-[#c9d1e4]"
                  >
                    <span class="truncate">{{ r.referrer }}</span>
                    <span class="shrink-0 font-mono text-[#ebd074] tabular-nums">{{ r.views }}</span>
                  </li>
                </ul>
                <p v-else class="mt-3 text-xs text-[#7e89a6]">Sin datos aún.</p>
              </div>
            </div>
          </div>
        </div>

        <!-- Fila 4: Uso de funciones de la Hermandad (histórico D1) -->
        <div class="grimorio-panel rounded-2xl p-6">
          <h2 class="font-display text-lg font-bold text-[#f3ede0]">
            Uso de funciones de la Hermandad (histórico)
          </h2>
          <div class="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-4">
              <div class="flex items-center gap-1.5 text-xs text-[#9da7c0]">
                <BookOpen class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                Grimorios
              </div>
              <p class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] tabular-nums">
                {{ overview.guild.books_count }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#808ba8] tabular-nums">
                {{ overview.guild.chapters_count }} caps · {{ overview.guild.chapter_reactions_count }} reacciones
              </p>
            </div>

            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-4">
              <div class="flex items-center gap-1.5 text-xs text-[#9da7c0]">
                <Calendar class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                Tablón
              </div>
              <p class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] tabular-nums">
                {{ overview.guild.events_count + overview.guild.requests_count }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#808ba8] tabular-nums">
                {{ overview.guild.events_count }} eventos · {{ overview.guild.requests_count }} pedidos ·
                {{ overview.guild.event_signups_count }} anotados
              </p>
            </div>

            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-4">
              <div class="flex items-center gap-1.5 text-xs text-[#9da7c0]">
                <ImageIcon class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                Galería y Ranking
              </div>
              <p class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] tabular-nums">
                {{ overview.guild.gallery_images_count + overview.guild.gallery_dungeons_count }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#808ba8] tabular-nums">
                {{ overview.guild.gallery_images_count }} fotos · {{ overview.guild.gallery_dungeons_count }} calabozos
              </p>
            </div>

            <div class="rounded-xl border border-white/10 bg-[#0b1020]/75 p-4">
              <div class="flex items-center gap-1.5 text-xs text-[#9da7c0]">
                <Shield class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                Roster y Logros
              </div>
              <p class="mt-1.5 font-display text-2xl font-bold text-[#f3ede0] tabular-nums">
                {{ overview.guild.roster_characters_count }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#808ba8] tabular-nums">
                {{ overview.guild.linked_alters_count }} vinculados ·
                {{ overview.guild.achievements_unlocked_count }} logros
              </p>
            </div>
          </div>
        </div>

        <!-- Fila 5: Tabla de actividad por usuario (sin emails ni datos sensibles) -->
        <div class="grimorio-panel rounded-2xl p-6">
          <div class="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 class="font-display text-lg font-bold text-[#f3ede0]">
                Actividad de usuarios ({{ filteredUsers.length }})
              </h2>
              <p class="text-xs text-[#9da7c0]">
                Uso por cuenta registrada (sin exponer correos ni datos privados).
              </p>
            </div>
            <div class="relative w-full sm:w-64">
              <Search
                class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7e89a6]"
                aria-hidden="true"
              />
              <input
                v-model="userSearch"
                type="search"
                class="grimorio-input pl-8 text-xs"
                placeholder="Buscar personaje o rol…"
              />
            </div>
          </div>

          <div class="mt-4 overflow-x-auto">
            <table class="w-full min-w-[740px] border-collapse text-left text-xs">
              <thead>
                <tr class="border-b border-white/10 text-[11px] tracking-wider text-[#808ba8] uppercase">
                  <th class="py-2.5 pr-3">Personaje / Cuenta</th>
                  <th class="px-3 py-2.5">Rol</th>
                  <th class="px-3 py-2.5 text-right">Accesos ({{ overview.days }}d)</th>
                  <th class="px-3 py-2.5 text-right">Libros / Caps</th>
                  <th class="px-3 py-2.5 text-right">Tablón</th>
                  <th class="px-3 py-2.5 text-right">Galería</th>
                  <th class="px-3 py-2.5 text-right">Alters</th>
                  <th class="py-2.5 pl-3 text-right">Última actividad</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-white/8">
                <tr
                  v-for="u in filteredUsers"
                  :key="u.id"
                  class="transition hover:bg-white/[0.03]"
                >
                  <td class="py-2.5 pr-3 font-semibold text-[#f3ede0]">
                    {{ u.display_name }}
                  </td>
                  <td class="px-3 py-2.5">
                    <span
                      class="inline-flex rounded-full border px-2 py-0.5 text-[10px] font-semibold"
                      :class="roleBadgeClass(u.role)"
                    >
                      {{ roleLabel(u.role) }}
                    </span>
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono font-bold text-[#ebd074] tabular-nums">
                    {{ u.views_period }}
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono text-[#c9d1e4] tabular-nums">
                    {{ u.books_count }} / {{ u.chapters_count }}
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono text-[#c9d1e4] tabular-nums">
                    {{ u.board_posts_count }}
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono text-[#c9d1e4] tabular-nums">
                    {{ u.gallery_uploads_count }}
                  </td>
                  <td class="px-3 py-2.5 text-right font-mono text-[#c9d1e4] tabular-nums">
                    {{ u.linked_chars_count }}
                  </td>
                  <td class="py-2.5 pl-3 text-right text-[11px] text-[#9da7c0] tabular-nums">
                    {{ formatDateTime(u.last_seen_at) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>
      </template>
    </div>
  </section>
</template>
