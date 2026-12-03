<template>
  <div v-if="group">
    <div class="row between">
      <div>
        <h1>{{ group.displayName }}</h1>
        <p class="muted">{{ group.musicStyle }} {{ group.locality }}</p>
      </div>
      <p v-if="group.inviteCode" class="muted">
        Código de invitación: <code>{{ group.inviteCode }}</code>
      </p>
    </div>
    <nav class="tabs">
      <NuxtLink :to="`/groups/${id}`" exact-active-class="active">Calendario</NuxtLink>
      <NuxtLink :to="`/groups/${id}/members`" active-class="active">Músicos</NuxtLink>
      <NuxtLink :to="`/groups/${id}/repertoire`" active-class="active">Repertorio</NuxtLink>
      <NuxtLink :to="`/groups/${id}/communications`" active-class="active">Comunicación</NuxtLink>
      <NuxtLink :to="`/groups/${id}/stats`" active-class="active">Estadísticas</NuxtLink>
      <NuxtLink :to="`/groups/${id}/payments`" active-class="active">Pagos</NuxtLink>
      <NuxtLink :to="`/groups/${id}/inventory`" active-class="active">Inventario</NuxtLink>
      <NuxtLink v-if="isAdmin" :to="`/groups/${id}/offers`" active-class="active"
        >Vacantes</NuxtLink
      >
      <NuxtLink v-if="hasSociety" :to="`/groups/${id}/society`" active-class="active"
        >Sociedad</NuxtLink
      >
      <NuxtLink v-if="isOwner" :to="`/groups/${id}/billing`" active-class="active">Plan</NuxtLink>
    </nav>
    <div v-if="showGuide" class="card row between guide-banner">
      <div>
        <strong>Primeros pasos: {{ progress.completed }} de {{ progress.total }}</strong>
        <span class="muted">
          · te faltan {{ progress.total - progress.completed }} para dejar todo listo</span
        >
      </div>
      <div class="row">
        <NuxtLink to="/welcome" class="primary" style="text-decoration: none">Ver guía</NuxtLink>
        <button class="link" @click="dismiss">Ocultar</button>
      </div>
    </div>
    <NuxtPage :group="group" />
  </div>
</template>

<script setup lang="ts">
const id = useRoute().params.id as string
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<any>(`/api/groups/${id}`, { headers })
const group = computed(() => data.value?.data)
const isAdmin = computed(() => group.value?.membership.role === 'admin')
const isOwner = computed(() => {
  const m = group.value?.membership
  return m?.role === 'admin' && (!m.permissions?.length || m.permissions.includes('Owner'))
})
const hasSociety = computed(() => {
  const m = group.value?.membership
  return (
    m?.role === 'admin' &&
    (!m.permissions?.length || m.permissions.includes('Owner') || m.permissions.includes('Society'))
  )
})
provide('isAdmin', isAdmin)

const progress = ref<any>(null)
const dismissed = ref(true)
onMounted(async () => {
  dismissed.value = localStorage.getItem(`legato-guide-${id}`) === '1'
  if (!isAdmin.value || dismissed.value) return
  try {
    progress.value = (await $fetch<any>(`/api/groups/${id}/onboarding`)).data
  } catch {
    /* sin guía */
  }
})
const showGuide = computed(
  () => !dismissed.value && progress.value && progress.value.completed < progress.value.total,
)
function dismiss() {
  localStorage.setItem(`legato-guide-${id}`, '1')
  dismissed.value = true
}
</script>
