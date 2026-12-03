<template>
  <form class="card narrow" @submit.prevent="submit">
    <h1>Crear cuenta</h1>
    <label>Nombre<input v-model="name" required /></label>
    <label>Email<input v-model="email" type="email" required autocomplete="email" /></label>
    <label
      >Contraseña (mín. 8)<input
        v-model="password"
        type="password"
        minlength="8"
        required
        autocomplete="new-password"
    /></label>
    <p v-if="error" class="error">{{ error }}</p>
    <button class="primary" :disabled="busy">Registrarme</button>
    <p class="muted">¿Ya tienes cuenta? <NuxtLink to="/login">Entra</NuxtLink></p>
  </form>
</template>

<script setup lang="ts">
const { user } = useAuth()
const name = ref(''),
  email = ref(''),
  password = ref(''),
  error = ref(''),
  busy = ref(false)
async function submit() {
  busy.value = true
  error.value = ''
  try {
    const r = await $fetch<any>('/api/auth/register', {
      method: 'POST',
      body: { name: name.value, email: email.value, password: password.value },
    })
    user.value = r.data
    await navigateTo('/')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
