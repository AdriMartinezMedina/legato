<template>
  <div class="copy-field">
    <code class="truncate">{{ value }}</code>
    <button type="button" class="btn btn--sm" @click="copy">
      <AppIcon :name="copied ? 'check' : 'copy'" :size="16" />{{ copied ? 'Copiado' : 'Copiar' }}
    </button>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ value: string }>()
const copied = ref(false)
const { toast } = useUi()
async function copy() {
  try {
    await navigator.clipboard.writeText(props.value)
    copied.value = true
    setTimeout(() => (copied.value = false), 2000)
  } catch {
    toast('No se pudo copiar: selecciona el texto y cópialo a mano.', true)
  }
}
</script>
