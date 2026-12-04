<template>
  <div class="stat">
    <div class="stat__value">
      <slot>{{ value }}</slot>
    </div>
    <div class="stat__label">{{ label }}</div>
    <div v-if="hint" class="stat__hint">{{ hint }}</div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ value?: string | number; label: string; hint?: string }>()
</script>
