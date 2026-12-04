<template>
  <span :class="['badge', tone !== 'neutral' && `badge--${tone}`]">
    <span v-if="dot" class="dot" aria-hidden="true" />{{ label }}
  </span>
</template>

<script setup lang="ts">
const props = defineProps<{ kind: StatusKind; value?: string | null; dot?: boolean }>()
const label = computed(() => statusLabel(props.kind, props.value))
const tone = computed(() => statusTone(props.kind, props.value))
</script>
