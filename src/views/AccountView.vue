<script setup>
import { ref, computed, onMounted, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import {
  Plus,
  BookOpen,
  Trash2,
  Shield,
  Clock,
  Users,
  Check,
  Pencil,
  Trophy,
  UserCheck,
  UserPlus,
  Link2,
  Unlink,
  Search,
  Swords,
  Lock,
} from 'lucide-vue-next'
import { apiFetch } from '@/lib/api'
import {
  BASE_BOOK_SKINS,
  BOOK_FORMATS,
  PROFESSION_BOOK_SKINS,
  WOW_RACES,
  getBookSkin,
  getClassesForRace,
  isBookSkinUnlocked,
  matchAllianceRaceClass,
} from '@/lib/skins'
import { characterSheetPath, wowClassColorClass } from '@/lib/wowhead'
import { useAuthStore } from '@/stores/auth'

const auth = useAuthStore()
const route = useRoute()
const router = useRouter()

const myBooks = ref([])
const myTrackedAlters = ref([])
const availableRosterChars = ref([])
const allRosterChars = ref([])
const selectedAdminRosterKey = ref('')
const alterSearch = ref('')
const busyAlterKey = ref('')
const activeActionTab = ref('libro') // 'libro' | 'alter'
const actionPanelRef = ref(null)
const loading = ref(true)
const error = ref('')
const statusMessage = ref('')
const creating = ref(false)

// Nombre de personaje para solicitar / identificar permiso
const characterNameInput = ref('')
const editingCharName = ref(false)
const savingCharName = ref(false)

// Gestión de miembros y libros (solo Admin — sin exponer mails)
const managedUsers = ref([])
const loadingUsers = ref(false)
const guildBooks = ref([])
const reassigningBookId = ref('')

const form = ref({
  name: '',
  title: '',
  race: 'Humano',
  class_name: 'Mago',
  avatar_url: '',
  book_title: '',
  book_skin: 'pergamino',
  book_format: 'directo',
  summary: '',
  user_id: '',
})

const availableClasses = computed(() => getClassesForRace(form.value.race))

watch(
  () => form.value.race,
  (nextRace) => {
    const allowed = getClassesForRace(nextRace)
    if (!allowed.includes(form.value.class_name)) {
      form.value.class_name = allowed[0]
    }
  },
)

const limitReached = computed(() => myBooks.value.length >= auth.maxCharacters)
const formLimitReached = computed(() => {
  if (!auth.isAdmin || !form.value.user_id || form.value.user_id === auth.user?.id) {
    return limitReached.value
  }
  const target = managedUsers.value.find((u) => u.id === form.value.user_id)
  return target ? Number(target.character_count || 0) >= auth.maxCharacters : false
})
const usagePercent = computed(() =>
  Math.min(100, Math.round((myBooks.value.length / Math.max(1, auth.maxCharacters)) * 100)),
)
const pendingCount = computed(
  () => managedUsers.value.filter((u) => u.role === 'pending').length,
)

const filteredAvailableAlters = computed(() => {
  const q = alterSearch.value.trim().toLowerCase()
  const list = availableRosterChars.value || []
  if (!q) return list
  return list.filter((c) => {
    const hay = `${c.display_name || ''} ${c.class_name || ''} ${c.race || ''}`.toLowerCase()
    return hay.includes(q)
  })
})

const altersWithoutBook = computed(() => {
  const bookNames = new Set(myBooks.value.map((b) => String(b.name || '').trim().toLowerCase()))
  return myTrackedAlters.value.filter(
    (c) => !bookNames.has(String(c.name || c.display_name || '').trim().toLowerCase()),
  )
})

const adminRosterWithoutBook = computed(() =>
  allRosterChars.value.filter((c) => !c.hasBook),
)

const assignableMembers = computed(() =>
  [...managedUsers.value].sort((a, b) => {
    if (a.id === auth.user?.id) return -1
    if (b.id === auth.user?.id) return 1
    const aName = (a.main_character_name || a.username || '').toLowerCase()
    const bName = (b.main_character_name || b.username || '').toLowerCase()
    return aName.localeCompare(bName, 'es')
  }),
)

function setActionTab(tab, scroll = false) {
  activeActionTab.value = tab === 'alter' ? 'alter' : 'libro'
  router
    .replace({ query: { ...route.query, tab: activeActionTab.value } })
    .catch(() => {})
  if (scroll && actionPanelRef.value) {
    actionPanelRef.value.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
}

function prefillBookFromAlter(alterChar, { scroll = true } = {}) {
  const name = alterChar.name || alterChar.display_name || ''
  if (name) form.value.name = name
  const matched = matchAllianceRaceClass(alterChar.race, alterChar.class_name)
  form.value.race = matched.race
  form.value.class_name = matched.class_name
  form.value.avatar_url = alterChar.avatar_url || ''
  if (auth.isAdmin) {
    form.value.user_id = alterChar.ownerId || auth.user?.id || ''
    selectedAdminRosterKey.value = alterChar.name_key || ''
  }
  setActionTab('libro', scroll)
}

function handleAdminRosterSelect(nameKey) {
  selectedAdminRosterKey.value = nameKey
  if (!nameKey) return
  const found = allRosterChars.value.find((c) => c.name_key === nameKey)
  if (!found) return
  prefillBookFromAlter(found, { scroll: false })
}

function flashStatus(msg) {
  statusMessage.value = msg
  setTimeout(() => {
    if (statusMessage.value === msg) statusMessage.value = ''
  }, 3500)
}

async function loadRosterAlters(force = false) {
  if (!auth.isMember) return
  try {
    const data = await apiFetch('/api/members', { force })
    const myMember = (data.members || []).find((m) => m.id === auth.user?.id)
    myTrackedAlters.value = (myMember?.characters || []).filter((c) => c.claimed || c.level > 0)
    availableRosterChars.value = data.unlinkedTracked || []

    // Lista unificada del roster completo para que los Oficiales puedan crear/asignar libros a cualquier PJ
    const unified = new Map()
    for (const m of data.members || []) {
      for (const c of m.characters || []) {
        const key = c.name_key || String(c.name || '').trim().toLowerCase()
        if (!key) continue
        unified.set(key, {
          name: c.name || c.display_name || '',
          name_key: key,
          race: c.race || '',
          class_name: c.class_name || '',
          level: Number(c.level || 0),
          avatar_url: c.avatar_url || '',
          ownerId: m.id,
          ownerName: m.display_name || '',
          hasBook: Boolean(c.book),
        })
      }
    }
    for (const u of data.unlinkedTracked || []) {
      const key = u.name_key || String(u.display_name || '').trim().toLowerCase()
      if (!key || unified.has(key)) continue
      unified.set(key, {
        name: u.display_name || '',
        name_key: key,
        race: u.race || '',
        class_name: u.class_name || '',
        level: Number(u.level || 0),
        avatar_url: u.avatar_url || '',
        ownerId: '',
        ownerName: '',
        hasBook: false,
      })
    }
    allRosterChars.value = [...unified.values()].sort(
      (a, b) => Number(a.hasBook) - Number(b.hasBook) || b.level - a.level || a.name.localeCompare(b.name, 'es'),
    )
  } catch {
    // No bloquear la vista principal de cuenta si falla la lectura auxiliar
  }
}

async function claimAlter(tracked) {
  if (!tracked?.name_key) return
  busyAlterKey.value = tracked.name_key
  error.value = ''
  try {
    await apiFetch(`/api/profiles/${encodeURIComponent(tracked.name_key)}/claim`, {
      method: 'POST',
      body: {},
    })
    flashStatus(`"${tracked.display_name}" quedó vinculado como alter en tu cuenta.`)
    await loadRosterAlters(true)
  } catch (err) {
    error.value = err.message
  } finally {
    busyAlterKey.value = ''
  }
}

async function unlinkAlter(alterChar) {
  const label = alterChar.name || alterChar.display_name || ''
  if (!window.confirm(`¿Desvincular "${label}" de tu cuenta?`)) return
  busyAlterKey.value = alterChar.name_key
  error.value = ''
  try {
    await apiFetch(`/api/profiles/${encodeURIComponent(alterChar.name_key)}/claim`, {
      method: 'DELETE',
    })
    flashStatus(`"${label}" fue desvinculado de tu cuenta.`)
    await loadRosterAlters(true)
  } catch (err) {
    error.value = err.message
  } finally {
    busyAlterKey.value = ''
  }
}

async function loadAdminUsers() {
  if (!auth.isAdmin) return
  loadingUsers.value = true
  try {
    const data = await apiFetch('/api/admin/users', { force: true })
    managedUsers.value = data.users || []
  } catch (err) {
    error.value = err.message
  } finally {
    loadingUsers.value = false
  }
}

async function loadGuildBooks(force = false) {
  if (!auth.isAdmin) return
  try {
    const data = await apiFetch('/api/books', { force })
    guildBooks.value = data.books || []
  } catch {
    // No bloquear la vista principal de cuenta si falla la lectura auxiliar
  }
}

function applyRequestedCharacterPrefill() {
  const pjKey = String(route.query.pj || '').trim().toLowerCase()
  if (!pjKey) return
  const candidate = allRosterChars.value.find(
    (c) =>
      c.name_key === pjKey ||
      String(c.name || '').trim().toLowerCase() === pjKey,
  )
  if (!candidate) return
  if (auth.isAdmin || candidate.ownerId === auth.user?.id) {
    prefillBookFromAlter(candidate, { scroll: true })
  }
}

async function loadMine() {
  if (!auth.initialized) {
    await auth.fetchMe()
  }
  if (!auth.isAuthenticated) {
    router.replace('/acceso')
    return
  }
  characterNameInput.value = auth.user?.main_character_name || ''
  if (!form.value.user_id && auth.user?.id) {
    form.value.user_id = auth.user.id
  }
  if (!form.value.name && auth.user?.main_character_name && !route.query.pj) {
    form.value.name = auth.user.main_character_name
  }

  loading.value = true
  try {
    const data = await apiFetch('/api/books?mine=1')
    myBooks.value = data.books || []
    auth.setCharacterCount(myBooks.value.length)
    await Promise.all([
      auth.isMember ? loadRosterAlters() : Promise.resolve(),
      auth.isAdmin ? loadAdminUsers() : Promise.resolve(),
      auth.isAdmin ? loadGuildBooks() : Promise.resolve(),
    ])
    applyRequestedCharacterPrefill()
  } catch (err) {
    error.value = err.message
  } finally {
    loading.value = false
  }
}

async function saveMainCharacterName() {
  error.value = ''
  savingCharName.value = true
  try {
    await auth.updateMainCharacterName(characterNameInput.value)
    editingCharName.value = false
    if (!form.value.name) {
      form.value.name = auth.user?.main_character_name || ''
    }
    flashStatus(
      auth.isPending
        ? `¡Listo! Tu solicitud quedó registrada con el personaje "${auth.user.main_character_name}".`
        : 'Nombre de personaje actualizado.',
    )
    if (auth.isAdmin) await loadAdminUsers()
  } catch (err) {
    error.value = err.message
  } finally {
    savingCharName.value = false
  }
}

async function createCharacter() {
  if (formLimitReached.value || !auth.isMember) return
  error.value = ''
  creating.value = true
  try {
    const payload = {
      name: form.value.name,
      title: form.value.title,
      race: form.value.race,
      class_name: form.value.class_name,
      avatar_url: form.value.avatar_url || '',
      book_title: form.value.book_title,
      book_skin: form.value.book_skin,
      book_format: form.value.book_format,
      summary: form.value.summary,
    }
    if (auth.isAdmin && form.value.user_id) {
      payload.user_id = form.value.user_id
    }
    const res = await apiFetch('/api/characters', {
      method: 'POST',
      body: payload,
    })
    selectedAdminRosterKey.value = ''
    form.value = {
      name: '',
      title: '',
      race: 'Humano',
      class_name: 'Mago',
      avatar_url: '',
      book_title: '',
      book_skin: 'pergamino',
      book_format: 'directo',
      summary: '',
      user_id: auth.user?.id || '',
    }
    await loadMine()
    if (res.character?.id) {
      router.push(`/libro/${res.character.id}`)
    }
  } catch (err) {
    error.value = err.message
  } finally {
    creating.value = false
  }
}

async function handleReassignBookOwner(book, nextUserId) {
  if (!auth.isAdmin || !book?.id || !nextUserId || nextUserId === book.user_id) return
  error.value = ''
  reassigningBookId.value = book.id
  try {
    const res = await apiFetch(`/api/characters/${encodeURIComponent(book.id)}`, {
      method: 'PATCH',
      body: { user_id: nextUserId },
    })
    guildBooks.value = guildBooks.value.map((b) =>
      b.id === book.id ? { ...b, ...res.character } : b,
    )
    const target = managedUsers.value.find((u) => u.id === nextUserId)
    const targetName = target?.main_character_name || target?.username || 'el miembro'
    flashStatus(`El libro de "${book.name}" fue asignado a ${targetName}.`)
    await Promise.all([loadMine(), loadAdminUsers(), loadGuildBooks(true)])
  } catch (err) {
    error.value = err.message
    await loadGuildBooks(true)
  } finally {
    reassigningBookId.value = ''
  }
}

async function deleteCharacter(book) {
  if (!window.confirm(`¿Eliminar a ${book.name} y todo su libro? Esta acción no se puede deshacer.`))
    return
  try {
    await apiFetch(`/api/characters/${encodeURIComponent(book.id)}`, { method: 'DELETE' })
    await loadMine()
  } catch (err) {
    error.value = err.message
  }
}

async function handleRoleChange(targetUser, nextRole) {
  error.value = ''
  try {
    const res = await apiFetch(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, {
      method: 'PATCH',
      body: { role: nextRole },
    })
    managedUsers.value = managedUsers.value.map((u) =>
      u.id === targetUser.id ? res.user : u,
    )
    const labelName = targetUser.main_character_name || targetUser.username
    flashStatus(`Permiso de ${labelName} actualizado a ${roleLabel(nextRole)}.`)
  } catch (err) {
    error.value = err.message
    await loadAdminUsers()
  }
}

async function handleDeleteUser(targetUser) {
  const labelName = targetUser.main_character_name || targetUser.username
  if (
    !window.confirm(
      `¿Eliminar la cuenta de "${labelName}" y todos sus personajes/libros asociados?`,
    )
  ) {
    return
  }
  error.value = ''
  try {
    await apiFetch(`/api/admin/users/${encodeURIComponent(targetUser.id)}`, {
      method: 'DELETE',
    })
    await loadAdminUsers()
    flashStatus(`Cuenta de "${labelName}" eliminada.`)
  } catch (err) {
    error.value = err.message
  }
}

function roleLabel(role) {
  if (role === 'admin') return 'Oficial (Admin)'
  if (role === 'member') return 'Miembro'
  return 'Pendiente'
}

function roleBadgeClass(role) {
  if (role === 'admin') return 'badge-spark'
  if (role === 'member') return 'border border-emerald-500/40 bg-emerald-500/12 text-emerald-300'
  return 'border border-amber-400/40 bg-amber-400/12 text-amber-300'
}

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === 'alter' || tab === 'libro') {
      activeActionTab.value = tab
    }
  },
  { immediate: true },
)

onMounted(loadMine)
</script>

<template>
  <section class="mx-auto max-w-7xl px-4 py-12 sm:px-6 lg:px-8">
    <div v-if="auth.user" class="space-y-8">
      <!-- Encabezado y Cupo de Alters (X / 10) -->
      <div class="grimorio-panel flex flex-col justify-between gap-6 rounded-2xl p-6 sm:flex-row sm:items-center sm:p-8">
        <div class="flex items-center gap-4">
          <img
            v-if="auth.user.avatar_url"
            :src="auth.user.avatar_url"
            :alt="auth.displayName"
            referrerpolicy="no-referrer"
            class="h-14 w-14 shrink-0 rounded-full border-2 border-[#d4af37]/60 object-cover"
          />
          <div>
            <div class="flex flex-wrap items-center gap-2.5">
              <h1 class="font-display text-2xl font-bold text-[#ebd074] sm:text-3xl">
                {{ auth.displayName }}
              </h1>
              <span
                class="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-semibold"
                :class="roleBadgeClass(auth.user.role)"
              >
                <Shield v-if="auth.isAdmin" class="h-3.5 w-3.5" />
                <Clock v-else-if="auth.isPending" class="h-3.5 w-3.5" />
                {{ roleLabel(auth.user.role) }}
              </span>
              <button
                v-if="!auth.needsCharacterName && !editingCharName"
                type="button"
                class="inline-flex items-center gap-1 text-xs text-[#9da7c0] hover:text-[#ebd074]"
                @click="editingCharName = true"
              >
                <Pencil class="h-3 w-3" />
                Cambiar nombre PJ
              </button>
            </div>
            <p class="mt-1 text-sm text-[#9da7c0]">
              {{
                auth.isMember
                  ? `Podés crear tu personaje principal y tus alters (hasta ${auth.maxCharacters} por cuenta) y editar tus propios libros.`
                  : 'Podés recorrer toda la web libremente. Cuando un Oficial apruebe tu personaje como Miembro podrás crear y editar tus libros.'
              }}
            </p>
            <div v-if="auth.isMember" class="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                class="btn-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs"
                @click="setActionTab('libro', true)"
              >
                <BookOpen class="h-3.5 w-3.5" aria-hidden="true" />
                Crear Libro
              </button>
              <button
                type="button"
                class="btn-outline-gold inline-flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-xs font-semibold"
                @click="setActionTab('alter', true)"
              >
                <UserPlus class="h-3.5 w-3.5" aria-hidden="true" />
                Agregar Alter
              </button>
              <RouterLink
                :to="`/logros?miembro=${encodeURIComponent(auth.user.id)}`"
                class="inline-flex items-center gap-1.5 rounded-full border border-white/12 bg-[#11192d] px-3.5 py-1.5 text-xs font-semibold text-[#c3cbe0] transition hover:border-[#d4af37]/50 hover:text-[#ebd074]"
              >
                <Trophy class="h-3.5 w-3.5 text-[#ebd074]" aria-hidden="true" />
                Mis logros y proezas →
              </RouterLink>
            </div>
          </div>
        </div>

        <div
          v-if="auth.isMember"
          class="w-full max-w-xs space-y-2 rounded-xl border border-white/10 bg-[#0b1020]/80 p-4"
        >
          <div class="flex items-center justify-between text-xs">
            <span class="font-semibold text-[#c9d1e4]">Cupo de Libros</span>
            <span class="font-display text-sm font-bold text-[#ebd074]">
              {{ myBooks.length }} / {{ auth.maxCharacters }}
            </span>
          </div>
          <div class="h-2 overflow-hidden rounded-full bg-white/10">
            <div
              class="h-full rounded-full transition-all duration-300"
              :class="limitReached ? 'bg-[#e80088]' : 'bg-[#d4af37]'"
              :style="{ width: `${usagePercent}%` }"
            />
          </div>
          <p class="text-[11px] text-[#8d98b5]">
            {{
              limitReached
                ? 'Llegaste al máximo de 10 libros permitidos por cuenta.'
                : `Te quedan ${auth.maxCharacters - myBooks.length} espacios disponibles · ${myTrackedAlters.length} ${myTrackedAlters.length === 1 ? 'alter vinculado' : 'alters vinculados'}.`
            }}
          </p>
        </div>
      </div>

      <div
        v-if="statusMessage"
        role="status"
        class="flex items-center gap-2 rounded-xl border border-emerald-500/40 bg-emerald-500/12 px-4 py-3 text-xs text-emerald-200"
      >
        <Check class="h-4 w-4 shrink-0" />
        {{ statusMessage }}
      </div>

      <p
        v-if="error"
        role="alert"
        class="rounded-xl border border-rose-500/40 bg-rose-500/12 px-4 py-3 text-xs text-rose-200"
      >
        {{ error }}
      </p>

      <!-- Paso 1 tras login con Google: indicar nombre de personaje (sin exponer mail) -->
      <div
        v-if="auth.needsCharacterName || editingCharName"
        class="grimorio-panel rounded-2xl border-[#d4af37]/55 p-6 sm:p-8"
      >
        <div class="flex items-start gap-3">
          <UserCheck class="mt-0.5 h-6 w-6 shrink-0 text-[#ebd074]" />
          <div class="w-full max-w-xl space-y-3">
            <h2 class="font-display text-xl font-bold text-[#ebd074]">
              ¿Cuál es el nombre de tu personaje en Starbomb?
            </h2>
            <p class="text-sm leading-relaxed text-[#b7c0d8]">
              Este nombre es lo único que verán los Oficiales para saber quién sos y otorgarte el rol de <strong class="text-[#f3ede0]">Miembro</strong>. Tu correo de Google permanece privado y nunca se muestra.
            </p>
            <form class="flex flex-col gap-3 sm:flex-row" @submit.prevent="saveMainCharacterName">
              <input
                v-model="characterNameInput"
                type="text"
                required
                minlength="2"
                maxlength="40"
                placeholder="Ej: Thaelen Brisaestelar"
                class="grimorio-input flex-1"
              />
              <button
                type="submit"
                :disabled="savingCharName"
                class="btn-gold shrink-0 rounded-xl px-6 py-2.5 text-xs disabled:opacity-60"
              >
                {{ savingCharName ? 'Guardando…' : 'Guardar Personaje' }}
              </button>
              <button
                v-if="editingCharName && !auth.needsCharacterName"
                type="button"
                class="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-[#c9d1e4]"
                @click="editingCharName = false"
              >
                Cancelar
              </button>
            </form>
          </div>
        </div>
      </div>

      <!-- Estado Pendiente (cuando ya cargó su nombre de personaje) -->
      <div
        v-if="auth.isPending && !auth.needsCharacterName"
        class="grimorio-panel rounded-2xl border-amber-400/35 p-8 text-center"
      >
        <Clock class="mx-auto h-10 w-10 text-amber-300" />
        <h2 class="mt-3 font-display text-xl font-bold text-[#ebd074]">
          Solicitud pendiente para {{ auth.user.main_character_name }}
        </h2>
        <p class="mx-auto mt-2 max-w-xl text-sm leading-relaxed text-[#b7c0d8]">
          Un Oficial de Starbomb ya puede ver tu solicitud con el nombre de personaje
          <strong class="text-[#f3ede0]">{{ auth.user.main_character_name }}</strong>. Apenas te marque como
          <strong class="text-[#ebd074]">Miembro</strong>, vas a poder crear hasta 10 personajes y escribir tus libros.
        </p>
        <div class="mt-6 flex flex-wrap justify-center gap-3">
          <RouterLink to="/biblioteca" class="btn-gold rounded-full px-6 py-2.5 text-xs">
            Explorar Biblioteca
          </RouterLink>
          <RouterLink to="/cronicas" class="btn-outline-gold rounded-full px-6 py-2.5 text-xs font-semibold">
            Ver Crónicas de Discord
          </RouterLink>
        </div>
      </div>

      <!-- Contenido para Miembros y Oficiales -->
      <div v-if="auth.isMember" class="grid grid-cols-1 gap-8 lg:grid-cols-12">
        <!-- Mis Libros / Personajes -->
        <div class="space-y-4 lg:col-span-7">
          <h2 class="font-display text-xl font-bold text-[#f3ede0]">
            Tus Personajes y Libros ({{ myBooks.length }})
          </h2>

          <div v-if="loading" class="grimorio-panel rounded-2xl p-10 text-center text-sm text-[#9da7c0]">
            Cargando tus personajes…
          </div>

          <div
            v-else-if="myBooks.length === 0"
            class="grimorio-panel rounded-2xl p-10 text-center text-sm text-[#9da7c0]"
          >
            Aún no creaste ningún personaje. Usá el formulario de la derecha para crear tu primer grimorio.
          </div>

          <div v-else class="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <article
              v-for="book in myBooks"
              :key="book.id"
              class="flex flex-col justify-between rounded-2xl p-5"
              :class="getBookSkin(book.book_skin).cssClass"
            >
              <div>
                <div class="flex items-center justify-between gap-2 text-xs">
                  <span class="book-pill rounded-full border px-2 py-0.5 text-[11px] font-semibold">
                    {{ getBookSkin(book.book_skin).short }}
                  </span>
                  <span class="book-meta">{{ book.chapter_count || 0 }} cap.</span>
                </div>
                <div class="mt-3 flex items-center gap-2">
                  <h3 class="font-display text-lg font-bold book-title">{{ book.name }}</h3>
                  <span
                    v-if="book.tracker?.level > 0"
                    class="book-pill rounded-md border px-1.5 py-0.5 text-[11px] font-bold"
                  >
                    Nv. {{ book.tracker.level }}
                  </span>
                </div>
                <p class="font-book text-sm font-semibold opacity-90">{{ book.book_title }}</p>
                <p class="mt-1 text-xs book-meta">
                  {{ book.race }} · {{ book.class_name }}
                </p>
                <div v-if="book.tracker?.professions?.length" class="mt-2 flex flex-wrap gap-1.5">
                  <span
                    v-for="prof in book.tracker.professions.slice(0, 3)"
                    :key="prof.id"
                    class="book-pill rounded-md border px-2 py-0.5 text-[11px] font-medium"
                  >
                    {{ prof.name }} {{ prof.skill }}/{{ prof.maxSkill }}
                  </span>
                </div>
              </div>

              <div class="mt-5 flex items-center justify-between gap-2 border-t pt-3 book-meta">
                <RouterLink
                  :to="`/libro/${book.id}`"
                  class="book-pill inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold"
                >
                  <BookOpen class="h-3.5 w-3.5" />
                  Escribir / Skin
                </RouterLink>
                <button
                  type="button"
                  class="rounded-lg border border-rose-500/40 p-1.5 text-rose-400 transition hover:bg-rose-500/15"
                  :aria-label="`Eliminar ${book.name}`"
                  @click="deleteCharacter(book)"
                >
                  <Trash2 class="h-3.5 w-3.5" />
                </button>
              </div>
            </article>
          </div>
        </div>

        <!-- Panel separado: Crear Libro vs Agregar Alter -->
        <div ref="actionPanelRef" class="grimorio-panel rounded-2xl p-6 lg:col-span-5">
          <div
            class="grid grid-cols-2 gap-2 border-b border-[var(--border-gold)] pb-4"
            role="tablist"
            aria-label="Acciones de cuenta"
          >
            <button
              type="button"
              role="tab"
              :aria-selected="activeActionTab === 'libro'"
              class="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition"
              :class="
                activeActionTab === 'libro'
                  ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
                  : 'border-white/10 bg-[#0c1224] text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
              "
              @click="setActionTab('libro')"
            >
              <BookOpen class="h-4 w-4" aria-hidden="true" />
              Crear Libro
            </button>

            <button
              type="button"
              role="tab"
              :aria-selected="activeActionTab === 'alter'"
              class="inline-flex items-center justify-center gap-2 rounded-xl border px-3 py-2.5 text-xs font-bold transition"
              :class="
                activeActionTab === 'alter'
                  ? 'border-[#ebd074] bg-[#d4af37]/20 text-[#f7e29c] shadow-[0_6px_18px_-10px_rgba(212,175,55,0.85)]'
                  : 'border-white/10 bg-[#0c1224] text-[#b7c0d8] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
              "
              @click="setActionTab('alter')"
            >
              <UserPlus class="h-4 w-4" aria-hidden="true" />
              Agregar Alter
            </button>
          </div>

          <!-- PESTAÑA 1: CREAR LIBRO (GRIMORIO EN LA BIBLIOTECA) -->
          <div v-if="activeActionTab === 'libro'" class="mt-5">
            <!-- Atajo para Oficiales: elegir cualquier personaje de Starbomb y asignarlo a un miembro -->
            <div
              v-if="auth.isAdmin"
              class="mb-4 space-y-3 rounded-xl border border-[#ebd074]/35 bg-[#0b1020]/80 p-3.5"
            >
              <div class="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#ebd074]">
                <Shield class="h-3.5 w-3.5" aria-hidden="true" />
                Oficial · Crear y asignar libro
              </div>

              <div v-if="adminRosterWithoutBook.length > 0">
                <label
                  for="admin-roster-picker"
                  class="mb-1 block text-xs font-semibold text-[#c9d1e4]"
                >
                  Autocompletar desde personaje de Starbomb sin libro ({{ adminRosterWithoutBook.length }})
                </label>
                <select
                  id="admin-roster-picker"
                  :value="selectedAdminRosterKey"
                  class="grimorio-input py-2 text-xs"
                  @change="handleAdminRosterSelect($event.target.value)"
                >
                  <option value="">— Elegir personaje del roster (o escribir a mano) —</option>
                  <option
                    v-for="pj in adminRosterWithoutBook"
                    :key="pj.name_key"
                    :value="pj.name_key"
                  >
                    {{ pj.name }}
                    {{ pj.level > 0 ? `(Nv. ${pj.level}` : '(' }}{{ pj.class_name ? ` ${pj.class_name}` : '' }}){{
                      pj.ownerName ? ` · Cuenta: ${pj.ownerName}` : ' · Sin cuenta'
                    }}
                  </option>
                </select>
              </div>

              <div>
                <label
                  for="admin-assign-owner"
                  class="mb-1 block text-xs font-semibold text-[#c9d1e4]"
                >
                  Asignar libro a cuenta / miembro
                </label>
                <select
                  id="admin-assign-owner"
                  v-model="form.user_id"
                  class="grimorio-input py-2 text-xs"
                >
                  <option
                    v-for="u in assignableMembers"
                    :key="u.id"
                    :value="u.id"
                  >
                    {{ u.main_character_name || u.username }}{{ u.id === auth.user.id ? ' (Tu cuenta)' : '' }} · {{ roleLabel(u.role) }} ({{ u.character_count || 0 }}/{{ auth.maxCharacters }})
                  </option>
                </select>
                <p class="mt-1 text-[11px] text-[#8d98b5]">
                  El miembro asignado podrá editar y escribir capítulos en este grimorio desde su propia cuenta.
                </p>
              </div>
            </div>

            <div
              v-else-if="altersWithoutBook.length > 0"
              class="mb-4 rounded-xl border border-[#d4af37]/30 bg-[#0b1020]/70 p-3"
            >
              <p class="text-[11px] font-semibold text-[#ebd074]">
                Autocompletar desde uno de tus alters vinculados:
              </p>
              <div class="mt-2 flex flex-wrap gap-1.5">
                <button
                  v-for="alt in altersWithoutBook"
                  :key="alt.key || alt.name_key"
                  type="button"
                  class="rounded-full border border-white/12 bg-[#141d34] px-2.5 py-1 text-[11px] font-medium text-[#d7deee] transition hover:border-[#ebd074]/60 hover:text-[#ebd074]"
                  @click="prefillBookFromAlter(alt)"
                >
                  {{ alt.name }}
                </button>
              </div>
            </div>

            <form class="space-y-4" @submit.prevent="createCharacter">
              <div>
                <label for="char-name" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Personaje del libro *
                </label>
                <input
                  id="char-name"
                  v-model="form.name"
                  type="text"
                  required
                  minlength="2"
                  maxlength="40"
                  :disabled="formLimitReached"
                  placeholder="Ej: Kaelen Vientoestelar"
                  class="grimorio-input"
                />
              </div>

              <div>
                <label for="char-book-title" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Título del libro
                </label>
                <input
                  id="char-book-title"
                  v-model="form.book_title"
                  type="text"
                  maxlength="90"
                  :disabled="formLimitReached"
                  placeholder="Ej: Diario de la Torre Norte"
                  class="grimorio-input"
                />
              </div>

              <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div>
                  <label for="char-race" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Raza (Alianza)</label>
                  <select id="char-race" v-model="form.race" :disabled="formLimitReached" class="grimorio-input">
                    <option v-for="r in WOW_RACES" :key="r" :value="r">{{ r }}</option>
                  </select>
                </div>
                <div>
                  <label for="char-class" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Clase disponible</label>
                  <select id="char-class" v-model="form.class_name" :disabled="formLimitReached" class="grimorio-input">
                    <option v-for="c in availableClasses" :key="c" :value="c">{{ c }}</option>
                  </select>
                </div>
              </div>

              <div>
                <label for="char-title" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">Título / Epíteto</label>
                <input
                  id="char-title"
                  v-model="form.title"
                  type="text"
                  :disabled="formLimitReached"
                  placeholder="Ej: Guardián del Archivo"
                  class="grimorio-input"
                />
              </div>

              <!-- Formato del libro: Capítulo directo vs Capítulo + Día (subtítulo) -->
              <div>
                <span class="mb-2 block text-xs font-semibold text-[#c9d1e4]">
                  Formato del libro
                </span>
                <div class="grid grid-cols-1 gap-2 sm:grid-cols-2" role="radiogroup" aria-label="Formato del libro">
                  <button
                    v-for="fmt in BOOK_FORMATS"
                    :key="fmt.id"
                    type="button"
                    role="radio"
                    :aria-checked="form.book_format === fmt.id"
                    :disabled="formLimitReached"
                    class="rounded-xl border px-3 py-2 text-left transition"
                    :class="
                      form.book_format === fmt.id
                        ? 'border-[#ebd074] bg-[#d4af37]/15 text-[#f7e29c]'
                        : 'border-white/10 bg-[#0b1020]/70 text-[#9da7c0] hover:border-[#d4af37]/45 hover:text-[#f3ede0]'
                    "
                    @click="form.book_format = fmt.id"
                  >
                    <span class="block text-xs font-bold">{{ fmt.name }}</span>
                    <span class="mt-0.5 block text-[11px] opacity-80">
                      {{ fmt.id === 'directo' ? 'Capítulos clásicos corridos' : 'Capítulos con Día como subtítulo' }}
                    </span>
                  </button>
                </div>
              </div>

              <!-- Selector visual de Skin inicial -->
              <div>
                <span class="mb-2 block text-xs font-semibold text-[#c9d1e4]">
                  Elegí el Skin inicial del libro
                </span>
                <div class="grid grid-cols-3 gap-2 sm:grid-cols-6">
                  <button
                    v-for="skin in BASE_BOOK_SKINS"
                    :key="skin.id"
                    type="button"
                    :disabled="formLimitReached"
                    class="flex flex-col items-center gap-1 rounded-xl border p-2 transition"
                    :class="
                      form.book_skin === skin.id
                        ? 'border-[#ebd074] bg-white/8'
                        : 'border-white/10 opacity-75 hover:opacity-100'
                    "
                    @click="form.book_skin = skin.id"
                  >
                    <span class="h-7 w-7 rounded-full" :style="{ background: skin.swatch }" />
                    <span class="text-[10px] font-medium text-[#d6dcee]">{{ skin.short }}</span>
                  </button>
                </div>

                <div class="mt-3">
                  <p class="mb-1.5 text-[10px] font-bold tracking-wider text-[#ebd074] uppercase">
                    Maestría de Profesión (se desbloquean al 300/300)
                  </p>
                  <div class="grid grid-cols-3 gap-2 sm:grid-cols-4">
                    <button
                      v-for="skin in PROFESSION_BOOK_SKINS"
                      :key="skin.id"
                      type="button"
                      :disabled="
                        formLimitReached ||
                        !isBookSkinUnlocked(skin, auth.user?.maxed_professions || [])
                      "
                      :title="
                        isBookSkinUnlocked(skin, auth.user?.maxed_professions || [])
                          ? `${skin.name} · Desbloqueada (${skin.requiresProfessionName} 300/300)`
                          : `Bloqueada · Alcanzá el logro de ${skin.requiresProfessionName} al 300/300 para desbloquear`
                      "
                      class="flex flex-col items-center gap-1 rounded-xl border p-2 transition"
                      :class="
                        !isBookSkinUnlocked(skin, auth.user?.maxed_professions || [])
                          ? 'cursor-not-allowed border-white/8 opacity-45'
                          : form.book_skin === skin.id
                            ? 'border-[#ebd074] bg-white/8'
                            : 'border-white/10 opacity-80 hover:opacity-100'
                      "
                      @click="
                        isBookSkinUnlocked(skin, auth.user?.maxed_professions || []) &&
                          (form.book_skin = skin.id)
                      "
                    >
                      <span
                        class="relative flex h-7 w-7 items-center justify-center rounded-full"
                        :style="{ background: skin.swatch }"
                      >
                        <Lock
                          v-if="!isBookSkinUnlocked(skin, auth.user?.maxed_professions || [])"
                          class="h-3.5 w-3.5 text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.95)]"
                          aria-hidden="true"
                        />
                      </span>
                      <span class="text-center text-[10px] leading-tight font-medium text-[#d6dcee]">
                        {{ skin.requiresProfessionName }}
                      </span>
                    </button>
                  </div>
                </div>
              </div>

              <div>
                <label for="char-summary" class="mb-1 block text-xs font-semibold text-[#c9d1e4]">
                  Presentación breve
                </label>
                <textarea
                  id="char-summary"
                  v-model="form.summary"
                  rows="3"
                  :disabled="formLimitReached"
                  placeholder="Una breve descripción de quién es tu personaje en Starbomb…"
                  class="grimorio-input"
                />
              </div>

              <button
                type="submit"
                :disabled="creating || formLimitReached"
                class="btn-gold inline-flex w-full items-center justify-center gap-2 rounded-xl py-2.5 text-sm disabled:opacity-50"
              >
                <Plus class="h-4 w-4" aria-hidden="true" />
                {{
                  formLimitReached
                    ? 'Cupo máximo (10/10) alcanzado en esa cuenta'
                    : creating
                      ? 'Creando libro…'
                      : auth.isAdmin && form.user_id && form.user_id !== auth.user.id
                        ? 'Crear y Asignar Libro'
                        : 'Crear Libro'
                }}
              </button>
            </form>
          </div>

          <!-- PESTAÑA 2: AGREGAR / VINCULAR ALTER DEL ROSTER DE STARBOMB -->
          <div v-else class="mt-5 space-y-5">
            <p class="text-xs leading-relaxed text-[#9da7c0]">
              Vinculá tus personajes y alters del roster oficial de <strong class="text-[#f3ede0]">Starbomb (WoW Forever)</strong> a tu cuenta sin necesidad de crearles un libro. Todos suman puntos en tu Salón de Logros.
            </p>

            <!-- Alters ya vinculados -->
            <div>
              <h3 class="text-xs font-bold uppercase tracking-wider text-[#ebd074]">
                Tus Alters Vinculados ({{ myTrackedAlters.length }})
              </h3>

              <p
                v-if="myTrackedAlters.length === 0"
                class="mt-2 rounded-xl border border-white/10 bg-[#0b1020]/65 px-3.5 py-3 text-xs text-[#9da7c0]"
              >
                Todavía no vinculaste ningún alter del roster. Elegí uno de la lista de abajo.
              </p>

              <ul v-else class="mt-2 space-y-2">
                <li
                  v-for="alt in myTrackedAlters"
                  :key="alt.key || alt.name_key"
                  class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1020]/75 px-3 py-2.5"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <img
                      v-if="alt.avatar_url"
                      :src="alt.avatar_url"
                      :alt="alt.name"
                      width="32"
                      height="32"
                      loading="lazy"
                      decoding="async"
                      class="h-8 w-8 shrink-0 rounded-lg border border-[#d4af37]/45 object-cover"
                    />
                    <span
                      v-else
                      class="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/35 bg-[#19243d] font-display text-[11px] font-bold text-[#ebd074]"
                    >
                      {{ (alt.name || 'PJ').slice(0, 2).toUpperCase() }}
                    </span>
                    <div class="min-w-0">
                      <RouterLink
                        :to="characterSheetPath(alt.name_key)"
                        class="block truncate font-display text-xs font-bold text-[#f3ede0] hover:text-[#ebd074] hover:underline"
                      >
                        {{ alt.name }}
                      </RouterLink>
                      <p class="truncate text-[11px] text-[#8d98b5]">
                        <span v-if="alt.level > 0" class="font-mono text-[#ebd074]">Nv. {{ alt.level }}</span>
                        <template v-if="alt.class_name">
                          · <span :class="wowClassColorClass(alt.class_name)">{{ alt.class_name }}</span>
                        </template>
                      </p>
                    </div>
                  </div>

                  <div class="flex shrink-0 items-center gap-1.5">
                    <RouterLink
                      :to="characterSheetPath(alt.name_key)"
                      :aria-label="`Ver ficha de ${alt.name}`"
                      class="rounded-lg border border-white/12 bg-white/5 p-1.5 text-[#c3cbe0] transition hover:border-[#ebd074]/55 hover:text-[#ebd074]"
                      title="Ver ficha en Armería"
                    >
                      <Swords class="h-3.5 w-3.5" aria-hidden="true" />
                    </RouterLink>
                    <button
                      v-if="!alt.book && !limitReached"
                      type="button"
                      class="rounded-lg border border-[#d4af37]/40 bg-[#d4af37]/12 px-2 py-1 text-[11px] font-semibold text-[#ebd074] transition hover:bg-[#d4af37]/25"
                      title="Crear un libro para este alter"
                      @click="prefillBookFromAlter(alt)"
                    >
                      + Libro
                    </button>
                    <button
                      v-if="alt.claimed"
                      type="button"
                      :disabled="busyAlterKey === alt.name_key"
                      :aria-label="`Desvincular ${alt.name}`"
                      class="rounded-lg border border-rose-500/35 p-1.5 text-rose-400 transition hover:bg-rose-500/15 disabled:opacity-50"
                      title="Desvincular de tu cuenta"
                      @click="unlinkAlter(alt)"
                    >
                      <Unlink class="h-3.5 w-3.5" aria-hidden="true" />
                    </button>
                  </div>
                </li>
              </ul>
            </div>

            <!-- Roster disponible para vincular -->
            <div class="border-t border-white/10 pt-4">
              <div class="flex items-center justify-between gap-2">
                <h3 class="text-xs font-bold uppercase tracking-wider text-[#ebd074]">
                  Agregar Alter del Roster ({{ filteredAvailableAlters.length }})
                </h3>
              </div>

              <div class="relative mt-2.5">
                <Search class="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#7f8aa8]" aria-hidden="true" />
                <input
                  v-model="alterSearch"
                  type="search"
                  aria-label="Buscar personaje en el roster de Starbomb"
                  placeholder="Buscar alter por nombre, clase o raza…"
                  class="grimorio-input py-2 pl-9 text-xs"
                />
              </div>

              <p
                v-if="filteredAvailableAlters.length === 0"
                class="mt-3 rounded-xl border border-white/10 bg-[#0b1020]/65 px-3.5 py-4 text-center text-xs text-[#9da7c0]"
              >
                No hay personajes sin vincular que coincidan con esa búsqueda.
              </p>

              <ul v-else class="mt-3 max-h-72 space-y-2 overflow-y-auto pr-1">
                <li
                  v-for="cand in filteredAvailableAlters"
                  :key="cand.name_key"
                  class="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#0b1020]/75 px-3 py-2"
                >
                  <div class="flex min-w-0 items-center gap-2.5">
                    <img
                      v-if="cand.avatar_url"
                      :src="cand.avatar_url"
                      :alt="cand.display_name"
                      width="30"
                      height="30"
                      loading="lazy"
                      decoding="async"
                      class="h-7.5 w-7.5 shrink-0 rounded-lg border border-[#d4af37]/40 object-cover"
                    />
                    <span
                      v-else
                      class="flex h-7.5 w-7.5 shrink-0 items-center justify-center rounded-lg border border-[#d4af37]/30 bg-[#19243d] font-display text-[11px] font-bold text-[#ebd074]"
                    >
                      {{ cand.display_name.slice(0, 2).toUpperCase() }}
                    </span>
                    <div class="min-w-0">
                      <p class="truncate font-display text-xs font-bold text-[#f3ede0]">
                        {{ cand.display_name }}
                      </p>
                      <p class="truncate text-[11px] text-[#8d98b5]">
                        <span v-if="cand.level > 0" class="font-mono text-[#ebd074]">Nv. {{ cand.level }}</span>
                        <template v-if="cand.class_name">
                          · <span :class="wowClassColorClass(cand.class_name)">{{ cand.class_name }}</span>
                        </template>
                        <template v-if="cand.race"> · {{ cand.race }}</template>
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    :disabled="busyAlterKey === cand.name_key"
                    class="btn-outline-gold inline-flex shrink-0 items-center gap-1 rounded-lg px-2.5 py-1.5 text-[11px] font-semibold disabled:opacity-50"
                    @click="claimAlter(cand)"
                  >
                    <Link2 class="h-3.5 w-3.5" aria-hidden="true" />
                    {{ busyAlterKey === cand.name_key ? 'Vinculando…' : 'Vincular' }}
                  </button>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <!-- PANEL ADMIN: Solicitudes y Permisos de Miembros (POR PERSONAJE, SIN EXPONER MAILS) -->
      <section v-if="auth.isAdmin" class="grimorio-panel rounded-2xl p-6 sm:p-8">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-gold)] pb-4">
          <div class="flex items-center gap-2.5">
            <Users class="h-5 w-5 text-[#ebd074]" />
            <div>
              <h2 class="font-display text-xl font-bold text-[#ebd074]">
                Permisos de Miembros por Personaje
              </h2>
              <p class="text-xs text-[#9da7c0]">
                Identificá cada solicitud por el nombre de personaje declarado (los correos permanecen ocultos).
              </p>
            </div>
          </div>

          <div class="flex items-center gap-2">
            <span
              v-if="pendingCount > 0"
              class="rounded-full border border-amber-400/45 bg-amber-400/15 px-3 py-1 text-xs font-semibold text-amber-300"
            >
              {{ pendingCount }} {{ pendingCount === 1 ? 'solicitud pendiente' : 'solicitudes pendientes' }}
            </span>
            <span class="badge-spark rounded-full px-3 py-1 text-xs font-semibold">
              {{ managedUsers.length }} cuentas
            </span>
          </div>
        </div>

        <div v-if="loadingUsers" class="py-8 text-center text-xs text-[#9da7c0]">
          Cargando solicitudes y miembros…
        </div>

        <div v-else class="mt-6 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div
            v-for="u in managedUsers"
            :key="u.id"
            class="flex flex-col justify-between gap-4 rounded-xl border border-white/10 bg-[#0c1224] p-4 sm:flex-row sm:items-center"
          >
            <div class="flex min-w-0 items-center gap-3">
              <img
                v-if="u.avatar_url"
                :src="u.avatar_url"
                :alt="u.main_character_name || u.username"
                referrerpolicy="no-referrer"
                class="h-10 w-10 shrink-0 rounded-full border border-[#d4af37]/40 object-cover"
              />
              <div
                v-else
                class="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-[#d4af37]/40 bg-[#1a243d] font-display text-xs font-bold text-[#ebd074]"
              >
                {{ (u.main_character_name || u.username).slice(0, 2).toUpperCase() }}
              </div>

              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-2">
                  <span class="truncate font-display text-sm font-bold text-[#f3ede0]">
                    {{ u.main_character_name || 'Sin personaje declarado aún' }}
                  </span>
                  <span
                    class="rounded-full px-2 py-0.5 text-[11px] font-semibold"
                    :class="roleBadgeClass(u.role)"
                  >
                    {{ roleLabel(u.role) }}
                  </span>
                </div>
                <p class="mt-0.5 truncate text-xs text-[#8d98b5]">
                  <template v-if="u.character_names">
                    Libros: {{ u.character_names }} ({{ u.character_count }}/{{ auth.maxCharacters }})
                  </template>
                  <template v-else>
                    {{ u.character_count || 0 }}/{{ auth.maxCharacters }} libros creados
                  </template>
                </p>
              </div>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <select
                :value="u.role"
                :disabled="u.id === auth.user.id"
                :aria-label="`Rol de ${u.main_character_name || u.username}`"
                class="grimorio-input w-auto py-1.5 text-xs"
                @change="handleRoleChange(u, $event.target.value)"
              >
                <option value="pending">Pendiente</option>
                <option value="member">Miembro</option>
                <option value="admin">Oficial</option>
              </select>

              <button
                v-if="u.id !== auth.user.id"
                type="button"
                class="rounded-lg border border-rose-500/40 p-2 text-rose-400 transition hover:bg-rose-500/15"
                :aria-label="`Eliminar cuenta de ${u.main_character_name || u.username}`"
                @click="handleDeleteUser(u)"
              >
                <Trash2 class="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </section>

      <!-- PANEL ADMIN: Libros de la Hermandad (reasignar dueño en 1 clic) -->
      <section v-if="auth.isAdmin && guildBooks.length > 0" class="grimorio-panel rounded-2xl p-6 sm:p-8">
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-gold)] pb-4">
          <div class="flex items-center gap-2.5">
            <BookOpen class="h-5 w-5 text-[#ebd074]" aria-hidden="true" />
            <div>
              <h2 class="font-display text-xl font-bold text-[#ebd074]">
                Libros de la Hermandad · Asignación
              </h2>
              <p class="text-xs text-[#9da7c0]">
                Reasigná cualquier grimorio a la cuenta del miembro correspondiente o abrilo para editar su ficha y capítulos.
              </p>
            </div>
          </div>
          <span class="badge-spark rounded-full px-3 py-1 text-xs font-semibold">
            {{ guildBooks.length }} {{ guildBooks.length === 1 ? 'libro' : 'libros' }}
          </span>
        </div>

        <div class="mt-5 grid grid-cols-1 gap-3 md:grid-cols-2">
          <div
            v-for="b in guildBooks"
            :key="b.id"
            class="flex flex-col justify-between gap-3 rounded-xl border border-white/10 bg-[#0c1224] p-4 sm:flex-row sm:items-center"
          >
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <RouterLink
                  :to="`/libro/${b.id}`"
                  class="truncate font-display text-sm font-bold text-[#f3ede0] transition hover:text-[#ebd074] hover:underline"
                >
                  {{ b.name }}
                </RouterLink>
                <span class="text-[11px]" :class="wowClassColorClass(b.class_name)">
                  {{ b.class_name }}
                </span>
              </div>
              <p class="mt-0.5 truncate font-book text-xs text-[#b7c0d8]">
                {{ b.book_title }}
              </p>
              <p class="mt-0.5 text-[11px] text-[#8d98b5]">
                {{ b.chapter_count || 0 }} cap. · Dueño actual:
                <strong class="text-[#ebd074]">{{ b.owner_username || 'Sin asignar' }}</strong>
              </p>
            </div>

            <div class="flex shrink-0 items-center gap-2">
              <select
                :value="b.user_id"
                :disabled="reassigningBookId === b.id"
                :aria-label="`Asignar libro de ${b.name} a miembro`"
                class="grimorio-input w-auto max-w-[200px] py-1.5 text-xs"
                @change="handleReassignBookOwner(b, $event.target.value)"
              >
                <option
                  v-for="u in assignableMembers"
                  :key="u.id"
                  :value="u.id"
                >
                  {{ u.main_character_name || u.username }}{{ u.id === auth.user.id ? ' (Tu cuenta)' : '' }}
                </option>
              </select>

              <RouterLink
                :to="`/libro/${b.id}`"
                class="btn-outline-gold shrink-0 rounded-lg px-2.5 py-1.5 text-xs font-semibold"
              >
                Abrir
              </RouterLink>
            </div>
          </div>
        </div>
      </section>
    </div>
  </section>
</template>
