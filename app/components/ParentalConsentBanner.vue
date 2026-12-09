<template>
  <div class="notice notice--brass verify-banner" role="status">
    <AppIcon name="users" />
    <div class="grow stack-sm">
      <span>
        <strong>Falta la autorización de tu madre, padre o tutor.</strong> Le hemos enviado un email
        para que la dé. Hasta entonces no puedes unirte a ninguna agrupación.
      </span>
      <span v-if="message" class="hint">{{ message }}</span>
    </div>
    <button type="button" class="btn btn--sm" :disabled="busy || sent" @click="resend">
      {{ sent ? 'Enviado' : busy ? 'Enviando…' : 'Reenviar' }}
    </button>
  </div>
</template>

<script setup lang="ts">
const { user } = useAuth()
const busy = ref(false),
  sent = ref(false),
  message = ref('')
async function resend() {
  busy.value = true
  message.value = ''
  try {
    const r = await $fetch<{ data: { alreadyGranted?: boolean } }>('/api/auth/resend-parental', {
      method: 'POST',
    })
    if (r.data.alreadyGranted && user.value)
      user.value = { ...user.value, parentalConsentPending: false }
    else {
      sent.value = true
      message.value = 'Pídele que revise su bandeja de entrada y la carpeta de spam.'
    }
  } catch (e) {
    message.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
