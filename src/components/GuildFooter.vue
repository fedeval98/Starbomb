<template>
  <footer class="mt-20 border-t border-[var(--border-gold)] bg-[#080c17]">
    <div
      class="mx-auto flex max-w-7xl flex-col items-center justify-between gap-6 px-4 py-10 text-sm text-[#9da7c0] sm:flex-row sm:px-6 lg:px-8"
    >
      <div class="flex items-center gap-3">
        <img
          src="/logo.webp"
          alt="Starbomb Guild"
          width="36"
          height="36"
          class="h-9 w-9 rounded-full ring-1 ring-[#d4af37]/50"
        />
        <div>
          <p class="font-display text-sm font-bold tracking-[0.14em] text-[#ebd074]">
            STARBOMB GUILD
          </p>
          <p class="text-xs text-[#7e89a6]">
            Archivo vivo de grimorios, rol y crónicas de nuestra hermandad.
          </p>
        </div>
      </div>

      <nav aria-label="Enlaces del pie" class="flex flex-wrap items-center justify-center gap-5 text-xs">
        <RouterLink to="/biblioteca" class="transition hover:text-[#ebd074]">Biblioteca</RouterLink>
        <RouterLink to="/miembros" class="transition hover:text-[#ebd074]">Miembros</RouterLink>
        <RouterLink to="/logros" class="transition hover:text-[#ebd074]">Logros</RouterLink>
        <RouterLink to="/cronicas" class="transition hover:text-[#ebd074]">Crónicas</RouterLink>
        <RouterLink to="/galeria" class="transition hover:text-[#ebd074]">Galería Oficial</RouterLink>
        <RouterLink to="/profesiones" class="transition hover:text-[#ebd074]">Profesiones 1–300</RouterLink>
        <RouterLink to="/addons" class="transition hover:text-[#ebd074]">Addons CurseForge</RouterLink>
      </nav>
    </div>
  </footer>
</template>
