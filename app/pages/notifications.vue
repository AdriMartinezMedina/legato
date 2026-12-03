<template>
  <div>
    <div class="row between">
      <h1>Notificaciones</h1>
      <button v-if="data?.unread" @click="readAll">Marcar todo como leído</button>
    </div>
    <ul class="list">
      <li v-for="n in data?.data" :key="n.id" :style="{ fontWeight: n.readAt ? 'normal' : '600' }">
        <NuxtLink class="grow" :to="n.link || '/'" @click="read(n)"
          >{{ n.title }} <span class="muted">{{ n.body }}</span></NuxtLink
        >
        <span class="muted">{{ n.createdAt }}</span>
      </li>
      <li v-if="!data?.data?.length" class="muted">Sin notificaciones.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>('/api/notifications', { headers })
const { unread } = useNotifications()
async function sync() {
  await refresh()
  unread.value = data.value?.unread ?? 0
}
async function read(n: any) {
  if (!n.readAt) {
    await $fetch('/api/notifications/read', { method: 'POST', body: { ids: [n.id] } })
    await sync()
  }
}
async function readAll() {
  await $fetch('/api/notifications/read', { method: 'POST', body: {} })
  await sync()
}
</script>
