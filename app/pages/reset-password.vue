<template>
  <AuthLayout
    title="Elige una contraseña nueva"
    subtitle="Se cerrará la sesión en el resto de dispositivos."
  >
    <div v-if="!token" class="stack">
      <p class="notice notice--danger" role="alert">
        <AppIcon name="alert" />El enlace no es válido. Pide uno nuevo.
      </p>
      <NuxtLink to="/forgot-password" class="btn btn--primary btn--block"
        >Pedir otro enlace</NuxtLink
      >
    </div>
    <form v-else class="stack" @submit.prevent="submit">
      <div class="field">
        <label for="reset-password">Contraseña nueva</label>
        <input
          id="reset-password"
          v-model="password"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
          aria-describedby="reset-password-hint"
        />
        <span id="reset-password-hint" class="hint">Mínimo 8 caracteres.</span>
      </div>
      <div class="field">
        <label for="reset-confirm">Repite la contraseña</label>
        <input
          id="reset-confirm"
          v-model="confirm"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
        />
      </div>
      <div v-if="error" class="notice notice--danger stack-sm" role="alert">
        <span><AppIcon name="alert" />{{ error }}</span>
        <NuxtLink v-if="expired" to="/forgot-password">Pedir otro enlace</NuxtLink>
      </div>
      <button class="btn btn--primary btn--block" :disabled="busy">
        {{ busy ? 'Guardando…' : 'Guardar y entrar' }}
      </button>
    </form>
  </AuthLayout>
</template>

<script setup lang="ts">
const { user } = useAuth()
const token = computed(() => {
  const t = String(useRoute().query.token ?? '')
  return /^[a-f0-9]{64}$/.test(t) ? t : ''
})
const password = ref(''),
  confirm = ref(''),
  error = ref(''),
  expired = ref(false),
  busy = ref(false)
async function submit() {
  error.value = ''
  expired.value = false
  if (password.value !== confirm.value) {
    error.value = 'Las contraseñas no coinciden'
    return
  }
  busy.value = true
  try {
    const r = await $fetch<Api<SessionUser>>('/api/auth/reset', {
      method: 'POST',
      body: { token: token.value, password: password.value },
    })
    user.value = r.data
    useUi().toast('Contraseña cambiada')
    await navigateTo('/')
  } catch (e) {
    error.value = errorMessage(e)
    const err = e as { statusCode?: number; response?: { status?: number } }
    expired.value = err?.statusCode === 400 || err?.response?.status === 400
  } finally {
    busy.value = false
  }
}
</script>
