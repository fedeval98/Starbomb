import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import { apiFetch } from '@/lib/api'

export const useAuthStore = defineStore('auth', () => {
  const user = ref(null)
  const characterCount = ref(0)
  const maxCharacters = ref(10)
  const googleConfigured = ref(false)
  const loading = ref(false)
  const initialized = ref(false)

  const isAuthenticated = computed(() => Boolean(user.value))
  const isAdmin = computed(() => user.value?.role === 'admin')
  const isMember = computed(() => user.value?.role === 'member' || user.value?.role === 'admin')
  const isPending = computed(() => user.value?.role === 'pending')
  const displayName = computed(
    () => user.value?.main_character_name || user.value?.username || 'Aventurero',
  )
  const needsCharacterName = computed(() =>
    Boolean(user.value && !String(user.value.main_character_name || '').trim()),
  )
  const remainingSlots = computed(() => Math.max(0, maxCharacters.value - characterCount.value))

  async function fetchMe() {
    loading.value = true
    try {
      const data = await apiFetch('/api/auth/me', { force: true })
      user.value = data.user || null
      characterCount.value = data.characterCount || 0
      maxCharacters.value = data.maxCharacters || 10
      googleConfigured.value = Boolean(data.googleConfigured)
    } catch {
      user.value = null
    } finally {
      loading.value = false
      initialized.value = true
    }
  }

  async function login(identifier, password) {
    const data = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: { identifier, password },
    })
    user.value = data.user
    characterCount.value = data.characterCount || 0
    maxCharacters.value = data.maxCharacters || 10
    initialized.value = true
    return data.user
  }

  async function updateMainCharacterName(mainCharacterName) {
    const data = await apiFetch('/api/auth/profile', {
      method: 'PATCH',
      body: { main_character_name: mainCharacterName },
    })
    user.value = data.user
    return data.user
  }

  async function logout() {
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' })
    } finally {
      user.value = null
      characterCount.value = 0
    }
  }

  function setCharacterCount(count) {
    characterCount.value = count
  }

  return {
    user,
    characterCount,
    maxCharacters,
    googleConfigured,
    loading,
    initialized,
    isAuthenticated,
    isAdmin,
    isMember,
    isPending,
    displayName,
    needsCharacterName,
    remainingSlots,
    fetchMe,
    login,
    updateMainCharacterName,
    logout,
    setCharacterCount,
  }
})
