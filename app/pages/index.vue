<template>
  <div>
    <h1>Mis agrupaciones</h1>
    <div class="grid">
      <NuxtLink v-for="g in groups" :key="g.id" :to="`/groups/${g.id}`" class="card">
        <h3>{{ g.displayName }}</h3>
        <p class="muted">{{ g.musicStyle || 'Agrupación' }} · {{ g.locality || '—' }}</p>
        <p>{{ g.memberCount }} miembros · {{ g.role }}</p>
      </NuxtLink>
      <p v-if="!groups?.length" class="muted">Aún no perteneces a ninguna agrupación.</p>
    </div>

    <div class="grid">
      <form class="card" @submit.prevent="create">
        <h3>Crear agrupación</h3>
        <label>Nombre<input v-model="form.displayName" required minlength="2" /></label>
        <label
          >Estilo<input v-model="form.musicStyle" placeholder="Banda, coro, orquesta…"
        /></label>
        <label>Localidad<input v-model="form.locality" /></label>
        <label>Código de referido (opcional)<input v-model="form.referralCode" /></label>
        <p v-if="createError" class="error">{{ createError }}</p>
        <button class="primary">Crear</button>
      </form>
      <form class="card" @submit.prevent="join">
        <h3>Unirme con código</h3>
        <label>Código de invitación<input v-model="code" required /></label>
        <p v-if="joinError" class="error">{{ joinError }}</p>
        <button class="primary">Unirme</button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data: res } = await useFetch<any>('/api/groups', { headers })
const groups = computed(() => res.value?.data as any[])
const form = reactive({ displayName: '', musicStyle: '', locality: '', referralCode: '' })
const code = ref(''),
  createError = ref(''),
  joinError = ref('')

async function create() {
  createError.value = ''
  try {
    const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v))
    const r = await $fetch<any>('/api/groups', { method: 'POST', body })
    await navigateTo(`/groups/${r.data.id}`)
  } catch (e) {
    createError.value = errorMessage(e)
  }
}
async function join() {
  joinError.value = ''
  try {
    const r = await $fetch<any>('/api/groups/join', {
      method: 'POST',
      body: { code: code.value.trim() },
    })
    await navigateTo(`/groups/${r.data.groupId}`)
  } catch (e) {
    joinError.value = errorMessage(e)
  }
}
</script>
