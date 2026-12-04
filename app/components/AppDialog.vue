<template>
  <dialog
    ref="el"
    :class="['dlg', size && `dlg--${size}`]"
    :aria-labelledby="titleId"
    @close="onClose"
    @click="onBackdrop"
  >
    <component :is="form ? 'form' : 'div'" class="dlg__inner" @submit.prevent="emit('submit')">
      <div class="dlg__grab" aria-hidden="true" />
      <header class="dlg__head">
        <div class="stack-sm" style="gap: 2px">
          <h2 :id="titleId">{{ title }}</h2>
          <p v-if="description" class="muted">{{ description }}</p>
        </div>
        <button type="button" class="icon-btn" aria-label="Cerrar" @click="open = false">
          <AppIcon name="x" />
        </button>
      </header>
      <div class="dlg__body"><slot /></div>
      <footer v-if="$slots.footer" class="dlg__foot"><slot name="footer" /></footer>
    </component>
  </dialog>
</template>

<script setup lang="ts">
// Diálogo modal nativo: centrado en escritorio y hoja inferior en móvil (ver .dlg en main.css)
defineProps<{
  title: string
  description?: string
  size?: 'narrow' | 'wide' | 'full'
  form?: boolean
}>()
const emit = defineEmits<{ submit: [] }>()
const open = defineModel<boolean>('open', { default: false })
const el = ref<HTMLDialogElement>()
const titleId = useId()

function sync(v: boolean) {
  const d = el.value
  if (!d) return
  if (v && !d.open) d.showModal()
  else if (!v && d.open) d.close()
}
watch(open, sync)
onMounted(() => sync(open.value))
function onClose() {
  open.value = false
}
function onBackdrop(e: MouseEvent) {
  if (e.target === el.value) open.value = false
}
</script>
