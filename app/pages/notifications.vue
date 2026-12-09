<template>
  <div class="page">
    <PageHeader
      title="Avisos"
      :subtitle="data?.unread ? `${data.unread} sin leer` : 'Estás al día.'"
    >
      <template v-if="data?.unread" #actions>
        <button type="button" class="btn" @click="readAll">
          <AppIcon name="check" />Marcar todo como leído
        </button>
      </template>
    </PageHeader>

    <template v-if="items.length">
      <section v-for="g in grouped" :key="g.label" class="stack-sm">
        <h2 class="overline">{{ g.label }}</h2>
        <ul class="rows">
          <li v-for="n in g.items" :key="n.id" :class="['notif', !n.readAt && 'unread']">
            <span class="notif__dot" :aria-label="n.readAt ? undefined : 'Sin leer'" />
            <NuxtLink class="grow notif__link" :to="n.link || '/'" @click="read(n)">
              <span class="notif__title">{{ n.title }}</span>
              <span v-if="n.body" class="muted notif__body">{{ n.body }}</span>
            </NuxtLink>
            <time class="muted" :datetime="n.createdAt">{{ fmtRelative(n.createdAt) }}</time>
          </li>
        </ul>
      </section>
    </template>
    <EmptyState
      v-else
      icon="bell"
      title="Sin avisos"
      text="Aquí verás las convocatorias, los cambios de eventos y los comunicados."
    />
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<AppNotification[], { unread: number }>>(
  '/api/notifications',
  { headers },
)
const { unread } = useNotifications()
const items = computed(() => data.value?.data ?? [])
const grouped = computed(() => {
  const startToday = new Date()
  startToday.setHours(0, 0, 0, 0)
  const startWeek = +startToday - 6 * 864e5
  const groups = [
    { label: 'Hoy', items: [] as AppNotification[] },
    { label: 'Esta semana', items: [] as AppNotification[] },
    { label: 'Anteriores', items: [] as AppNotification[] },
  ]
  for (const n of items.value) {
    const t = +toDate(n.createdAt)
    groups[t >= +startToday ? 0 : t >= startWeek ? 1 : 2]!.items.push(n)
  }
  return groups.filter((g) => g.items.length)
})
async function sync() {
  await refresh()
  unread.value = data.value?.unread ?? 0
}
async function read(n: AppNotification) {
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

<style scoped>
.notif {
  flex-wrap: nowrap !important;
  align-items: flex-start !important;
}
.notif__dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin-top: 8px;
  flex: none;
}
.unread .notif__dot {
  background: var(--brand);
}
.notif__link {
  display: grid;
  gap: 2px;
  color: var(--ink);
}
.notif__title {
  font-weight: 500;
}
.unread .notif__title {
  font-weight: 650;
}
time {
  white-space: nowrap;
}
</style>
