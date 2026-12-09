<template>
  <div class="auth">
    <aside class="auth__panel" aria-hidden="true">
      <span class="brand"><BrandMark :size="36" />Legato</span>
      <span class="auth__staff" />
      <p class="auth__tagline">Toda tu agrupación, en un mismo atril.</p>
      <p style="opacity: 0.85; max-width: 36ch">
        Ensayos, asistencia, partituras, pagos y socios para bandas, coros y orquestas.
      </p>
    </aside>
    <div class="auth__main">
      <div class="auth__card">
        <NuxtLink to="/login" class="brand hide-touch-brand"><BrandMark />Legato</NuxtLink>
        <div class="stack-sm">
          <h1>{{ title }}</h1>
          <p v-if="subtitle" class="page-header__sub">{{ subtitle }}</p>
        </div>
        <slot />
      </div>
      <LegalFooter />
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ title: string; subtitle?: string }>()
</script>

<style scoped>
@media (min-width: 1024px) {
  .hide-touch-brand {
    display: none;
  }
}
</style>
