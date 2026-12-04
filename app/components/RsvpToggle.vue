<template>
  <div class="seg" role="group" :aria-label="label || 'Mi respuesta'">
    <button
      type="button"
      class="yes"
      :aria-pressed="modelValue === 'confirmed'"
      :disabled="disabled"
      @click="emit('choose', 'confirmed')"
    >
      <AppIcon name="check" :size="16" />Voy
    </button>
    <button
      type="button"
      class="no"
      :aria-pressed="modelValue === 'declined'"
      :disabled="disabled"
      @click="emit('choose', 'declined')"
    >
      <AppIcon name="x" :size="16" />No voy
    </button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ modelValue?: string | null; label?: string; disabled?: boolean }>()
const emit = defineEmits<{ choose: [value: 'confirmed' | 'declined'] }>()
</script>
