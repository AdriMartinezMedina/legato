<template>
  <form class="card narrow" @submit.prevent="submit">
    <h1>Entrar en Legato</h1>
    <p v-if="demo" class="card muted">
      Demo con datos de ejemplo (se reinician periódicamente):
      <button type="button" @click="fillDemo">usar admin@legato.demo / legato-demo</button>
    </p>
    <label>Email<input v-model="email" type="email" required autocomplete="email" /></label>
    <label
      >Contraseña<input v-model="password" type="password" required autocomplete="current-password"
    /></label>
    <p v-if="error" class="error">{{ error }}</p>
    <button class="primary" :disabled="busy">Entrar</button>
    <p class="muted">¿Sin cuenta? <NuxtLink to="/register">Regístrate</NuxtLink></p>
  </form>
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
    const r = await $fetch<any>('/api/auth/login', {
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
