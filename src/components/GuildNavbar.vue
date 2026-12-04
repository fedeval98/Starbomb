<script setup>
import { ref } from 'vue'
import { useRouter, useRoute } from 'vue-router'
import { BookOpen, Menu, X, Shield, LogOut, User } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const router = useRouter()
const route = useRoute()
const mobileOpen = ref(false)

const navLinks = [
  { name: 'Inicio', to: '/' },
  { name: 'Biblioteca', to: '/biblioteca' },
  { name: 'Miembros', to: '/miembros' },
  { name: 'Crónicas', to: '/cronicas' },
  { name: 'Galería', to: '/galeria' },
  { name: 'Profesiones', to: '/profesiones' },
  { name: 'Addons', to: '/addons' },
]

function isActive(to) {
  if (to === '/') return route.path === '/'
  if (to === '/miembros') {
    return (
      route.path.startsWith('/miembros') ||
      route.path.startsWith('/personaje') ||
      route.path.startsWith('/logros')
    )
  }
  return route.path.startsWith(to)
}

async function handleLogout() {
  await auth.logout()
  mobileOpen.value = false
  router.push('/')
}
</script>

<template>
  <header
    class="sticky top-0 z-40 border-b border-[var(--border-gold)] bg-[#090d1a]/92 backdrop-blur-md"
  >
    <div class="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-8">
      <!-- Brand -->
      <RouterLink
        to="/"
        class="group flex shrink-0 items-center gap-2.5 focus-visible:rounded-lg sm:gap-3"
        @click="mobileOpen = false"
      >
        <img
          src="/logo.webp"
          alt="Emblema de Starbomb Guild"
          width="42"
          height="42"
          class="h-10 w-10 shrink-0 rounded-full ring-2 ring-[#d4af37]/60 transition-transform duration-200 group-hover:scale-105"
        />
        <span class="whitespace-nowrap font-display text-lg font-bold tracking-[0.14em] text-[#ebd074] sm:text-xl">
          STARBOMB
        </span>
      </RouterLink>

      <!-- Desktop Navigation (solo desde lg: 1024px para evitar desbordes en tablets 768-1023px) -->
      <nav aria-label="Navegación principal" class="hidden min-w-0 items-center gap-0.5 lg:flex xl:gap-1">
        <RouterLink
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          class="relative whitespace-nowrap rounded-lg px-2.5 py-2 text-sm font-medium xl:px-3.5"
          :class="
            isActive(link.to)
              ? 'text-[#ebd074]'
              : 'text-[#b7c0d8] hover:bg-white/5 hover:text-[#f3ede0]'
          "
        >
          {{ link.name }}
          <span
            v-if="isActive(link.to)"
            class="absolute inset-x-2.5 bottom-0.5 h-[2px] rounded-full bg-[#d4af37] xl:inset-x-3"
          />
        </RouterLink>
      </nav>

      <!-- Account / Auth Pill -->
      <div class="hidden shrink-0 items-center gap-2 lg:flex">
        <template v-if="auth.isAuthenticated">
          <RouterLink
            to="/mi-cuenta"
            class="flex items-center gap-2 rounded-full border border-[var(--border-gold)] bg-[#141c32] py-1.5 pl-2 pr-3 text-sm transition hover:border-[#ebd074]"
          >
            <img
              v-if="auth.user.avatar_url"
              :src="auth.user.avatar_url"
              :alt="auth.displayName"
              width="28"
              height="28"
              referrerpolicy="no-referrer"
              class="h-7 w-7 shrink-0 rounded-full object-cover"
            />
            <span
              v-else
              class="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#1f2b4b] font-display text-xs font-bold text-[#ebd074]"
            >
              {{ auth.displayName.slice(0, 2).toUpperCase() }}
            </span>
            <span class="max-w-[108px] truncate font-medium text-[#f3ede0] xl:max-w-[150px]">
              {{ auth.displayName }}
            </span>
            <span
              v-if="auth.isAdmin"
              class="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#e80088]/20 px-2 py-0.5 text-[11px] font-semibold text-[#ff70c2]"
              title="Rol Administrador"
            >
              <Shield class="h-3 w-3" />
              Oficial
            </span>
            <span
              v-else-if="auth.isPending"
              class="shrink-0 rounded-full border border-amber-400/40 bg-amber-400/15 px-2 py-0.5 text-[11px] font-semibold text-amber-300"
              title="Pendiente de habilitación como miembro"
            >
              Pendiente
            </span>
            <span
              v-else
              class="h-2 w-2 shrink-0 rounded-full bg-[#e80088] shadow-[0_0_8px_#e80088]"
              aria-hidden="true"
            />
          </RouterLink>

          <button
            type="button"
            class="shrink-0 rounded-full border border-white/10 p-2 text-[#9da7c0] transition hover:border-[#d4af37]/50 hover:text-[#f3ede0]"
            aria-label="Cerrar sesión"
            title="Cerrar sesión"
            @click="handleLogout"
          >
            <LogOut class="h-4 w-4" />
          </button>
        </template>

        <RouterLink
          v-else
          to="/acceso"
          class="btn-outline-gold inline-flex shrink-0 items-center gap-2 whitespace-nowrap rounded-full px-4 py-1.5 text-sm font-semibold"
        >
          <User class="h-4 w-4" />
          Ingresar
        </RouterLink>
      </div>

      <!-- Mobile & Tablet Menu Toggle (< 1024px) -->
      <button
        type="button"
        class="inline-flex shrink-0 items-center justify-center rounded-lg border border-[var(--border-gold)] p-2 text-[#ebd074] lg:hidden"
        :aria-expanded="mobileOpen"
        aria-label="Abrir menú de navegación"
        @click="mobileOpen = !mobileOpen"
      >
        <X v-if="mobileOpen" class="h-5 w-5" />
        <Menu v-else class="h-5 w-5" />
      </button>
    </div>

    <!-- Mobile & Tablet Drawer -->
    <div
      v-if="mobileOpen"
      class="border-t border-[var(--border-gold)] bg-[#0b1020] px-4 py-4 lg:hidden"
    >
      <nav aria-label="Navegación móvil" class="flex flex-col gap-1">
        <RouterLink
          v-for="link in navLinks"
          :key="link.to"
          :to="link.to"
          class="rounded-lg px-3 py-2.5 text-sm font-medium"
          :class="isActive(link.to) ? 'bg-[#d4af37]/15 text-[#ebd074]' : 'text-[#c3cbe0]'"
          @click="mobileOpen = false"
        >
          {{ link.name }}
        </RouterLink>
      </nav>

      <div class="mt-3 border-t border-[var(--border-gold)] pt-3">
        <template v-if="auth.isAuthenticated">
          <div class="flex items-center justify-between gap-2">
            <RouterLink
              to="/mi-cuenta"
              class="flex items-center gap-2 text-sm font-semibold text-[#ebd074]"
              @click="mobileOpen = false"
            >
              <BookOpen class="h-4 w-4" />
              {{ auth.displayName }} ({{ auth.characterCount }}/{{ auth.maxCharacters }} PJ)
            </RouterLink>
            <button
              type="button"
              class="rounded-lg border border-white/15 px-3 py-1.5 text-xs text-[#c3cbe0]"
              @click="handleLogout"
            >
              Salir
            </button>
          </div>
        </template>
        <RouterLink
          v-else
          to="/acceso"
          class="btn-gold block w-full rounded-xl py-2.5 text-center text-sm"
          @click="mobileOpen = false"
        >
          Ingresar / Crear cuenta
        </RouterLink>
      </div>
    </div>
  </header>
</template>
