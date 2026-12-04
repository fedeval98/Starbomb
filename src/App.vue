<script setup>
import { onMounted } from 'vue'
import { useAuthStore } from '@/stores/auth'
import GuildNavbar from '@/components/GuildNavbar.vue'
import GuildFooter from '@/components/GuildFooter.vue'

const auth = useAuthStore()

onMounted(() => {
  auth.fetchMe()
})
</script>

<template>
  <div class="flex min-h-screen flex-col">
    <a
      href="#contenido-principal"
      class="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:rounded-lg focus:bg-[#ebd074] focus:px-4 focus:py-2 focus:text-sm focus:font-bold focus:text-[#0c1120]"
    >
      Saltar al contenido principal
    </a>

    <GuildNavbar />

    <main id="contenido-principal" class="min-h-screen flex-1">
      <RouterView />
    </main>

    <GuildFooter />
  </div>
</template>
