<template>
  <div class="notice notice--brass verify-banner" role="status">
    <AppIcon name="mail" />
    <div class="grow stack-sm">
      <span>
        <strong>Confirma tu email.</strong> Te hemos enviado un enlace a
        <strong>{{ email }}</strong>. Lo necesitas para crear agrupaciones y recibir avisos por
        email.
      </span>
      <span v-if="message" class="hint">{{ message }}</span>
    </div>
    <button type="button" class="btn btn--sm" :disabled="busy || sent" @click="resend">
      {{ sent ? 'Enviado' : busy ? 'Enviando…' : 'Reenviar' }}
    </button>
  </div>
</template>

<script setup lang="ts">
defineProps<{ email: string }>()
const { user } = useAuth()
const busy = ref(false),
  sent = ref(false),
  message = ref('')
async function resend() {
  busy.value = true
  message.value = ''
  try {
    const r = await $fetch<{ data: { alreadyVerified?: boolean } }>(
      '/api/auth/resend-verification',
      { method: 'POST' },
    )
    if (r.data.alreadyVerified && user.value) user.value = { ...user.value, emailVerified: true }
    else {
      sent.value = true
      message.value = 'Revisa tu bandeja de entrada y la carpeta de spam.'
    }
  } catch (e) {
    message.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>

<style scoped>
.verify-banner {
  align-items: center;
  margin-bottom: var(--space-4);
}
</style>
