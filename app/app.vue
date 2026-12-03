<template>
  <div>
    <header class="top">
      <NuxtLink to="/" class="brand">♪ Legato</NuxtLink>
      <NuxtLink v-if="!user" to="/pricing">Precios</NuxtLink>
      <nav v-if="user">
        <NuxtLink to="/welcome">Primeros pasos</NuxtLink>
        <NuxtLink to="/pricing">Precios</NuxtLink>
        <NuxtLink to="/offers">Bolsa de músicos</NuxtLink>
        <NuxtLink to="/portal">Mi sociedad</NuxtLink>
        <NuxtLink to="/notifications"
          >Avisos<span v-if="unread" class="badge">{{ unread }}</span></NuxtLink
        >
        <NuxtLink to="/account">Cuenta</NuxtLink>
        <span class="muted">{{ user.name }}</span>
        <button class="link" @click="logout">Salir</button>
      </nav>
    </header>
    <main class="container"><NuxtPage /></main>
  </div>
</template>

<script setup lang="ts">
const { user, logout } = useAuth()
const { unread, poll } = useNotifications()
onMounted(() => {
  poll()
  const t = setInterval(() => user.value && poll(), 60_000)
  onBeforeUnmount(() => clearInterval(t))
})
watch(user, (u) => (u ? poll() : (unread.value = 0)))
</script>
