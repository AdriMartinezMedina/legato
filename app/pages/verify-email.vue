<template>
  <AuthLayout title="Confirmar tu email" :subtitle="subtitle">
    <div v-if="state === 'ok'" class="stack">
      <p class="notice notice--success" role="status">
        <AppIcon name="check" />Email confirmado. Ya puedes crear agrupaciones y recibir avisos.
      </p>
      <NuxtLink :to="user ? '/' : '/login'" class="btn btn--primary btn--block">
        {{ user ? 'Ir a mis agrupaciones' : 'Entrar' }}
      </NuxtLink>
    </div>
    <div v-else-if="state === 'error'" class="stack">
      <p class="notice notice--danger" role="alert"><AppIcon name="alert" />{{ error }}</p>
      <NuxtLink :to="user ? '/' : '/login'" class="btn btn--block">
        {{ user ? 'Volver a Legato y pedir otro enlace' : 'Entrar para pedir otro enlace' }}
      </NuxtLink>
    </div>
    <p v-else class="muted" role="status">Comprobando el enlace…</p>
  </AuthLayout>
</template>

<script setup lang="ts">
const { user, refresh } = useAuth()
const token = String(useRoute().query.token ?? '')
const subtitle = 'Un paso más para usar Legato con tu agrupación.'
const state = ref<'checking' | 'ok' | 'error'>('checking'),
  error = ref('')

// Se confirma al abrir la página: el token solo marca el email como verificado, no inicia sesión
onMounted(async () => {
  if (!token) {
    state.value = 'error'
    error.value = 'El enlace no es válido. Usa el del último email que recibiste.'
    return
  }
  try {
    await $fetch('/api/auth/verify-email', { method: 'POST', body: { token } })
    state.value = 'ok'
    if (user.value) await refresh()
  } catch (e) {
    state.value = 'error'
    error.value = errorMessage(e)
  }
})
</script>
