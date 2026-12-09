<template>
  <AuthLayout
    title="Recuperar la contraseña"
    subtitle="Te enviaremos un enlace para elegir una contraseña nueva."
  >
    <div v-if="sent" class="notice notice--success" role="status">
      <AppIcon name="mail" />
      <span>
        Si <strong>{{ email }}</strong> tiene una cuenta en Legato, recibirás un email con el enlace
        en unos minutos. Caduca en 1 hora. Revisa también la carpeta de spam.
      </span>
    </div>
    <form v-else class="stack" @submit.prevent="submit">
      <div class="field">
        <label for="forgot-email">Email</label>
        <input id="forgot-email" v-model="email" type="email" required autocomplete="email" />
      </div>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <button class="btn btn--primary btn--block" :disabled="busy">
        {{ busy ? 'Enviando…' : 'Enviar enlace' }}
      </button>
    </form>
    <p class="muted" style="text-align: center">
      <NuxtLink to="/login">Volver a entrar</NuxtLink>
    </p>
  </AuthLayout>
</template>

<script setup lang="ts">
const email = ref(String(useRoute().query.email ?? '')),
  error = ref(''),
  busy = ref(false),
  sent = ref(false)
async function submit() {
  busy.value = true
  error.value = ''
  try {
    await $fetch('/api/auth/forgot', { method: 'POST', body: { email: email.value } })
    sent.value = true
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
