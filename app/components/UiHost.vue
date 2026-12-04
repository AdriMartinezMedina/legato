<template>
  <AppDialog
    :open="!!pending"
    :title="pending?.title ?? ''"
    :description="pending?.message"
    size="narrow"
    form
    @update:open="(v) => !v && cancel()"
    @submit="accept"
  >
    <div v-if="pending?.input" class="field">
      <label :for="inputId">{{ pending.input.label }}</label>
      <input
        :id="inputId"
        v-model="text"
        :placeholder="pending.input.placeholder"
        :required="pending.input.required !== false"
        autocomplete="off"
      />
      <span v-if="pending.input.hint" class="hint">{{ pending.input.hint }}</span>
    </div>
    <template #footer>
      <button type="button" class="btn" @click="cancel">
        {{ pending?.cancelLabel || 'Cancelar' }}
      </button>
      <button :class="['btn', pending?.danger ? 'btn--danger-solid' : 'btn--primary']">
        {{ pending?.confirmLabel || 'Aceptar' }}
      </button>
    </template>
  </AppDialog>
  <div class="toasts" role="status" aria-live="polite">
    <div v-for="t in toasts" :key="t.id" :class="['toast', t.error && 'toast--error']">
      <AppIcon :name="t.error ? 'alert' : 'check'" :size="18" />{{ t.text }}
    </div>
  </div>
</template>

<script setup lang="ts">
const { pending, toasts, settle } = useUi()
const text = ref('')
const inputId = useId()
watch(pending, () => (text.value = ''))
function cancel() {
  if (pending.value) settle(pending.value.input ? null : false)
}
function accept() {
  const p = pending.value
  if (!p) return
  if (p.input) {
    const v = text.value.trim()
    if (!v && p.input.required !== false) return
    settle(v)
  } else settle(true)
}
</script>
