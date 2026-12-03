<template>
  <div>
    <h2>Vacantes</h2>
    <form class="card" @submit.prevent="create">
      <div class="grid">
        <label>Título<input v-model="form.title" required /></label>
        <label
          >Instrumento
          <select v-model="form.instrumentId">
            <option value="">—</option>
            <option v-for="i in instruments" :key="i.id" :value="i.id">{{ i.id }}</option>
          </select>
        </label>
      </div>
      <label>Descripción<textarea v-model="form.description" rows="2" /></label>
      <p v-if="error" class="error">{{ error }}</p>
      <button class="primary">Publicar vacante</button>
    </form>
    <div v-for="o in offers" :key="o.id" class="card" style="margin: 1rem 0">
      <h3>
        {{ o.title }} <span class="badge">{{ o.instrumentId || 'cualquier instrumento' }}</span>
      </h3>
      <button @click="toggle(o)">
        {{ open === o.id ? 'Ocultar' : `Candidatos (${o.applications})` }}
      </button>
      <ul v-if="open === o.id" class="list">
        <li v-for="a in apps" :key="a.id">
          <span class="grow"
            >{{ a.name }} <span class="muted">{{ a.email }}</span> {{ a.message }}</span
          >
          <span class="badge">{{ a.status }}</span>
          <button @click="mark(o, a, 'selected')">Seleccionar</button>
          <button @click="mark(o, a, 'discarded')">Descartar</button>
        </li>
      </ul>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/offers`, { headers })
const { data: ins } = await useFetch<any>('/api/instruments')
const offers = computed(() => data.value?.data as any[])
const instruments = computed(() => ins.value?.data as any[])
const form = reactive({ title: '', instrumentId: '', description: '' })
const error = ref(''),
  open = ref(''),
  apps = ref<any[]>([])

async function create() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/offers`, {
      method: 'POST',
      body: {
        title: form.title,
        instrumentId: form.instrumentId || undefined,
        description: form.description || undefined,
      },
    })
    form.title = form.description = ''
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function load(o: any) {
  apps.value = (await $fetch<any>(`/api/groups/${id}/offers/${o.id}/applications`)).data
}
async function toggle(o: any) {
  open.value = open.value === o.id ? '' : o.id
  if (open.value) await load(o)
}
async function mark(o: any, a: any, status: string) {
  await $fetch(`/api/groups/${id}/offers/${o.id}/applications/${a.id}`, {
    method: 'PATCH',
    body: { status },
  })
  await load(o)
}
</script>
