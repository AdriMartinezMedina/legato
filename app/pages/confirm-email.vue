<template>
  <AuthLayout
    title="Confirmar el email nuevo"
    subtitle="Último paso para cambiar el email de tu cuenta."
  >
    <div v-if="state === 'ok'" class="stack">
      <p class="notice notice--success" role="status">
        <AppIcon name="check" />Listo: tu email es ahora <strong>{{ newEmail }}</strong>.
      </p>
      <NuxtLink :to="user ? '/account' : '/login'" class="btn btn--primary btn--block">
        {{ user ? 'Ir a Mi cuenta' : 'Entrar' }}
      </NuxtLink>
    </div>
    <div v-else-if="state === 'error'" class="stack">
      <p class="notice notice--danger" role="alert"><AppIcon name="alert" />{{ error }}</p>
      <NuxtLink :to="user ? '/account' : '/login'" class="btn btn--block">
        {{ user ? 'Volver a Mi cuenta' : 'Entrar' }}
      </NuxtLink>
    </div>
    <p v-else class="muted" role="status">Comprobando el enlace…</p>
  </AuthLayout>
</template>

<script setup lang="ts">
const { user, refresh } = useAuth()
const token = String(useRoute().query.token ?? '')
const state = ref<'checking' | 'ok' | 'error'>('checking'),
  error = ref(''),
  newEmail = ref('')

onMounted(async () => {
  if (!token) {
    state.value = 'error'
    error.value = 'El enlace no es válido. Usa el del último email que recibiste.'
    return
  }
  try {
    const r = await $fetch<{ data: { email: string } }>('/api/account/email/confirm', {
      method: 'POST',
      body: { token },
    })
    newEmail.value = r.data.email
    state.value = 'ok'
    if (user.value) await refresh()
  } catch (e) {
    state.value = 'error'
    error.value = errorMessage(e)
  }
})
</script>
