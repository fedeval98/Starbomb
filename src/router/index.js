import { createRouter, createWebHistory } from 'vue-router'
import HomeView from '@/views/HomeView.vue'

const DEFAULT_TITLE = 'Starbomb Guild — Crónicas y Grimorios de Rol'

const router = createRouter({
  history: createWebHistory(import.meta.env.BASE_URL),
  scrollBehavior() {
    return { top: 0 }
  },
  routes: [
    {
      path: '/',
      name: 'home',
      component: HomeView,
      meta: { title: DEFAULT_TITLE },
    },
    {
      path: '/biblioteca',
      name: 'library',
      component: () => import('@/views/LibraryView.vue'),
      meta: { title: 'Biblioteca de Grimorios — Starbomb Guild' },
    },
    {
      path: '/libro/:id',
      name: 'book',
      component: () => import('@/views/BookView.vue'),
      meta: { title: 'Grimorio de Personaje — Starbomb Guild' },
    },
    {
      path: '/miembros',
      name: 'members',
      component: () => import('@/views/MembersView.vue'),
      meta: { title: 'Miembros y Armería — Starbomb Guild' },
    },
    {
      path: '/personaje/:nameKey',
      name: 'character-sheet',
      component: () => import('@/views/CharacterSheetView.vue'),
      meta: { title: 'Ficha de Armería — Starbomb Guild' },
    },
    {
      path: '/logros',
      name: 'achievements',
      component: () => import('@/views/AchievementsView.vue'),
      meta: { title: 'Salón de Logros y Proezas — Starbomb Guild' },
    },
    {
      path: '/cronicas',
      name: 'chronicles',
      component: () => import('@/views/ChroniclesView.vue'),
      meta: { title: 'Crónicas de Discord — Starbomb Guild' },
    },
    {
      path: '/galeria',
      name: 'gallery',
      component: () => import('@/views/GalleryView.vue'),
      meta: { title: 'Galería Oficial — Starbomb Guild' },
    },
    {
      path: '/profesiones',
      name: 'professions',
      component: () => import('@/views/ProfessionsView.vue'),
      meta: { title: 'Guías Óptimas de Profesiones 1–300 — Starbomb Guild' },
    },
    {
      path: '/addons',
      name: 'addons',
      component: () => import('@/views/AddonsView.vue'),
      meta: { title: 'Addons Recomendados — Starbomb Guild' },
    },
    {
      path: '/mi-cuenta',
      name: 'account',
      component: () => import('@/views/AccountView.vue'),
      meta: { title: 'Mi Cuenta y Personajes — Starbomb Guild' },
    },
    {
      path: '/acceso',
      name: 'auth',
      component: () => import('@/views/AuthView.vue'),
      meta: { title: 'Ingresar — Starbomb Guild' },
    },
    {
      path: '/metrics',
      name: 'metrics',
      component: () => import('@/views/MetricsView.vue'),
      meta: { title: 'Panel de Métricas — Starbomb Guild' },
    },
  ],
})

let lastTrackedPath = ''
let lastTrackedAt = 0

function trackPageHit(to) {
  if (typeof window === 'undefined' || typeof fetch !== 'function') return
  const path = String(to?.path || '/')
  if (path.startsWith('/metrics')) return
  const now = Date.now()
  if (path === lastTrackedPath && now - lastTrackedAt < 2500) return
  lastTrackedPath = path
  lastTrackedAt = now

  try {
    fetch('/api/metrics/hit', {
      method: 'POST',
      credentials: 'include',
      keepalive: true,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        path,
        route_name: String(to?.name || ''),
        referrer: typeof document !== 'undefined' ? document.referrer || '' : '',
      }),
    }).catch(() => {})
  } catch {
    // No bloquear navegación si falla telemetría
  }
}

router.afterEach((to) => {
  if (typeof document !== 'undefined') {
    document.title = to.meta?.title || DEFAULT_TITLE
  }
  trackPageHit(to)
})

export default router
