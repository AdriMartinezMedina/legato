<template>
  <div class="empty">
    <span class="empty__icon"><AppIcon :name="icon || 'info'" :size="24" /></span>
    <p class="empty__title">{{ title }}</p>
    <p v-if="text" class="muted">{{ text }}</p>
    <slot />
  </div>
</template>

<script setup lang="ts">
defineProps<{ title: string; text?: string; icon?: string }>()
</script>
