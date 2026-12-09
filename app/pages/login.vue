<template>
  <AuthLayout title="Entrar en Legato" subtitle="Accede a tus agrupaciones, ensayos y partituras.">
    <div v-if="demo" class="notice">
      <AppIcon name="info" />
      <div class="stack-sm">
        <span>Demo con datos de ejemplo (se reinician periódicamente).</span>
        <button type="button" class="btn btn--sm" @click="fillDemo">
          Usar admin@legato.demo / legato-demo
        </button>
      </div>
    </div>
    <p v-if="useRoute().query.deleted" class="notice notice--success" role="status">
      <AppIcon name="check" />Tu cuenta se ha borrado. Gracias por usar Legato.
    </p>
    <form class="stack" @submit.prevent="submit">
      <div class="field">
        <label for="login-email">Email</label>
        <input id="login-email" v-model="email" type="email" required autocomplete="email" />
      </div>
      <div class="field">
        <div class="row between">
          <label for="login-password">Contraseña</label>
          <NuxtLink :to="{ path: '/forgot-password', query: email ? { email } : {} }" class="hint">
            ¿La has olvidado?
          </NuxtLink>
        </div>
        <input
          id="login-password"
          v-model="password"
          type="password"
          required
          autocomplete="current-password"
        />
      </div>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <button class="btn btn--primary btn--block" :disabled="busy">
        {{ busy ? 'Entrando…' : 'Entrar' }}
      </button>
    </form>
    <p class="muted" style="text-align: center">
      ¿Sin cuenta? <NuxtLink to="/register">Regístrate gratis</NuxtLink> ·
      <NuxtLink to="/pricing">Precios</NuxtLink>
    </p>
  </AuthLayout>
</template>

<script setup lang="ts">
const { user } = useAuth()
const demo = useRuntimeConfig().public.demo
function fillDemo() {
  email.value = 'admin@legato.demo'
  password.value = 'legato-demo'
}
const next = computed(() => String(useRoute().query.next ?? '/'))
const email = ref(''),
  password = ref(''),
  error = ref(''),
  busy = ref(false)
async function submit() {
  busy.value = true
  error.value = ''
  try {
    const r = await $fetch<Api<SessionUser>>('/api/auth/login', {
      method: 'POST',
      body: { email: email.value, password: password.value },
    })
    user.value = r.data
    await navigateTo(next.value.startsWith('/') && !next.value.startsWith('//') ? next.value : '/')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
