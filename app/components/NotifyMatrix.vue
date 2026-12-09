<template>
  <div class="stack-sm">
    <h3 id="notify-matrix-title">Qué avisos recibes y por dónde</h3>
    <p class="muted">
      Desmarca lo que no quieras. Los avisos sin marcar en «App» tampoco aparecen en la campana.
    </p>
    <div class="matrix-wrap">
      <table class="matrix" aria-labelledby="notify-matrix-title">
        <thead>
          <tr>
            <th scope="col">Aviso</th>
            <th v-for="ch in CHANNELS" :key="ch.key" scope="col" class="c">{{ ch.label }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="cat in prefs.categories" :key="cat.key">
            <th scope="row">
              <span class="cat">{{ cat.label }}</span>
              <span class="muted desc">{{ cat.description }}</span>
            </th>
            <td v-for="ch in CHANNELS" :key="ch.key" class="c">
              <input
                type="checkbox"
                :checked="prefs.channels[cat.key]?.[ch.key] && !off(ch.key)"
                :disabled="busy || off(ch.key)"
                :aria-label="`${cat.label}: ${ch.label}`"
                :data-testid="`notify-${cat.key}-${ch.key}`"
                @change="set(cat.key, ch.key, ($event.target as HTMLInputElement).checked)"
              />
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <p v-if="!prefs.notifyEmail || !prefs.notifyPush" class="muted">
      <AppIcon name="info" :size="16" style="vertical-align: -3px" />
      {{
        !prefs.notifyEmail && !prefs.notifyPush
          ? 'Email y push están desactivados para toda la cuenta.'
          : !prefs.notifyEmail
            ? 'El email está desactivado para toda la cuenta.'
            : 'Las notificaciones push están desactivadas para toda la cuenta.'
      }}
    </p>
    <p v-if="error" class="notice notice--danger" role="alert">
      <AppIcon name="alert" />{{ error }}
    </p>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ prefs: AccountPreferences }>()
const emit = defineEmits<{ changed: [] }>()
const CHANNELS = [
  { key: 'app', label: 'App' },
  { key: 'email', label: 'Email' },
  { key: 'push', label: 'Push' },
] as const
const busy = ref(false),
  error = ref('')
const off = (ch: string) =>
  (ch === 'email' && !props.prefs.notifyEmail) || (ch === 'push' && !props.prefs.notifyPush)
async function set(cat: string, ch: string, on: boolean) {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/account/preferences', {
      method: 'PUT',
      body: { channels: { [cat]: { [ch]: on } } },
    })
    emit('changed')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.matrix-wrap {
  overflow-x: auto;
}
.matrix {
  width: 100%;
  border-collapse: collapse;
}
.matrix th,
.matrix td {
  padding: var(--space-2) var(--space-2);
  border-bottom: 1px solid var(--line);
  text-align: left;
  font-weight: normal;
}
.matrix thead th {
  font-size: 13px;
  font-weight: 600;
}
.matrix .c {
  text-align: center;
  width: 64px;
}
.matrix input {
  width: 20px;
  height: 20px;
  accent-color: var(--brand);
  cursor: pointer;
}
.cat {
  display: block;
  font-weight: 600;
}
.desc {
  display: block;
  font-size: 13px;
}
</style>
