<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { Shield, Lock, ChevronDown, ChevronUp } from 'lucide-vue-next'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const showBackup = ref(false)
const identifier = ref('')
const password = ref('')
const error = ref('')
const submitting = ref(false)

const oauthErrorMessage = computed(() => {
  const code = route.query.error
  if (code === 'google_not_configured') {
    return 'El acceso con Google aún necesita configurar GOOGLE_CLIENT_ID y GOOGLE_CLIENT_SECRET en Cloudflare.'
  }
  if (code === 'google_cancelled') {
    return 'Se canceló el inicio de sesión con Google. Podés volver a intentarlo cuando quieras.'
  }
  if (code === 'google_failed') {
    return 'No se pudo completar la validación con Google. Intentá nuevamente.'
  }
  return ''
})

async function handleBackupLogin() {
  error.value = ''
  submitting.value = true
  try {
    await auth.login(identifier.value, password.value)
    router.push('/mi-cuenta')
  } catch (err) {
    error.value = err.message || 'No se pudo iniciar sesión.'
  } finally {
    submitting.value = false
  }
}

function fillAdminBackup() {
  showBackup.value = true
  error.value = ''
  identifier.value = 'Aldric'
  password.value = 'starbomb-admin'
}

onMounted(() => {
  if (!auth.initialized) auth.fetchMe()
})
</script>

<template>
  <section class="mx-auto max-w-lg px-4 py-14 sm:px-6">
    <div class="grimorio-panel rounded-2xl p-6 sm:p-8">
      <div class="text-center">
        <img
          src="/logo.webp"
          alt="Starbomb Guild"
          width="60"
          height="60"
          class="mx-auto h-15 w-15 rounded-full ring-2 ring-[#d4af37]/60"
        />
        <h1 class="mt-4 font-display text-2xl font-bold text-[#ebd074]">
          Acceso Rápido · Starbomb
        </h1>
        <p class="mt-2 text-sm leading-relaxed text-[#9da7c0]">
          Cualquiera puede recorrer la web sin iniciar sesión. Si sos miembro de la guild, ingresá en un clic con Google para solicitar permiso y escribir tus libros.
        </p>
      </div>

      <p
        v-if="oauthErrorMessage"
        role="alert"
        class="mt-5 rounded-xl border border-amber-400/40 bg-amber-400/12 px-4 py-3 text-xs leading-relaxed text-amber-200"
      >
        {{ oauthErrorMessage }}
      </p>

      <!-- Botón principal: Login rápido con Google -->
      <div class="mt-7 space-y-4">
        <a
          href="/api/auth/google"
          class="flex w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-5 py-3.5 text-sm font-bold text-[#141824] shadow-lg transition hover:-translate-y-0.5 hover:bg-[#f6f7fb]"
        >
          <svg class="h-5 w-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
            <path
              fill="#4285F4"
              d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58v3h3.86c2.26-2.09 3.56-5.17 3.56-8.82z"
            />
            <path
              fill="#34A853"
              d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.86-3c-1.08.72-2.45 1.16-4.07 1.16-3.13 0-5.78-2.11-6.73-4.96H1.29v3.09C3.26 21.3 7.31 24 12 24z"
            />
            <path
              fill="#FBBC05"
              d="M5.27 14.29c-.25-.72-.38-1.49-.38-2.29s.14-1.57.38-2.29V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.98-3.09z"
            />
            <path
              fill="#EA4335"
              d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.98 3.09c.95-2.85 3.6-4.96 6.73-4.96z"
            />
          </svg>
          Continuar con Google
        </a>

        <div class="rounded-xl border border-[var(--border-gold)] bg-[#0b1020]/75 p-4 text-xs leading-relaxed text-[#b7c0d8]">
          <p class="flex items-center gap-1.5 font-semibold text-[#ebd074]">
            <Lock class="h-3.5 w-3.5" />
            Privacidad y permisos de hermandad
          </p>
          <ul class="mt-2 space-y-1 text-[12px] text-[#9da7c0]">
            <li>1. Ingresás con Google sin crear contraseñas nuevas.</li>
            <li>2. Te pedimos solo el <strong class="text-[#f3ede0]">nombre de tu personaje</strong> para identificar tu solicitud.</li>
            <li>3. <strong class="text-[#f3ede0]">Tu correo nunca se muestra</strong> en el panel de permisos ni a otros jugadores.</li>
          </ul>
        </div>
      </div>

      <!-- Acceso de respaldo para Oficiales (colapsable) -->
      <div class="mt-6 border-t border-white/10 pt-4">
        <button
          type="button"
          class="flex w-full items-center justify-between text-xs font-medium text-[#8d98b5] transition hover:text-[#ebd074]"
          @click="showBackup = !showBackup"
        >
          <span class="inline-flex items-center gap-1.5">
            <Shield class="h-3.5 w-3.5" />
            Acceso de respaldo (Oficial)
          </span>
          <ChevronUp v-if="showBackup" class="h-4 w-4" />
          <ChevronDown v-else class="h-4 w-4" />
        </button>

        <form v-if="showBackup" class="mt-4 space-y-3" @submit.prevent="handleBackupLogin">
          <div>
            <label for="backup-user" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Usuario oficial
            </label>
            <input
              id="backup-user"
              v-model="identifier"
              type="text"
              required
              placeholder="Ej: Aldric"
              class="grimorio-input"
            />
          </div>

          <div>
            <label for="backup-pass" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
              Clave de respaldo
            </label>
            <input
              id="backup-pass"
              v-model="password"
              type="password"
              required
              placeholder="••••••••"
              class="grimorio-input"
            />
          </div>

          <p
            v-if="error"
            role="alert"
            class="rounded-xl border border-rose-500/40 bg-rose-500/12 px-3 py-2 text-xs text-rose-200"
          >
            {{ error }}
          </p>

          <div class="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              class="text-[11px] text-[#9da7c0] underline hover:text-[#ebd074]"
              @click="fillAdminBackup"
            >
              Completar acceso oficial inicial
            </button>
            <button
              type="submit"
              :disabled="submitting"
              class="btn-outline-gold rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-60"
            >
              {{ submitting ? 'Ingresando…' : 'Entrar como Oficial' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>
