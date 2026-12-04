<template>
  <span
    :class="['avatar', size && `avatar--${size}`]"
    :style="{ background: sectionColor(instrument) }"
    aria-hidden="true"
    >{{ initials(name) }}</span
  >
</template>

<script setup lang="ts">
// Color por familia del instrumento (Madera, Metal, Percusión, Cuerda, Voz, Dirección)
defineProps<{ name?: string | null; instrument?: string | null; size?: 'sm' | 'lg' }>()
</script>
