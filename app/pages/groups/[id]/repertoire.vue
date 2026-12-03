<template>
  <div>
    <h2>Repertorio</h2>
    <form v-if="isAdmin" class="row" @submit.prevent="add">
      <input v-model="title" placeholder="Título" required />
      <input v-model="composer" placeholder="Compositor" />
      <button class="primary">Añadir obra</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <p v-if="info" class="muted">{{ info }}</p>
    <ul class="list">
      <li v-for="p in pieces" :key="p.id" style="flex-wrap: wrap">
        <span class="grow"
          ><strong>{{ p.title }}</strong> <span class="muted">{{ p.composer }}</span></span
        >
        <button style="margin: 0" @click="toggle(p)">Partituras</button>
        <div v-if="open === p.id" class="card" style="flex-basis: 100%">
          <ul class="list">
            <li v-for="s in scores" :key="s.id">
              <a class="grow" :href="`/api/groups/${id}/repertoire/${p.id}/scores/${s.id}`">{{
                s.filename
              }}</a>
              <span class="badge">{{ s.instrumentId || 'general' }}</span>
              <button v-if="isAdmin" class="danger" style="margin: 0" @click="removeScore(p, s)">
                Borrar
              </button>
            </li>
            <li v-if="!scores.length" class="muted">Sin partituras para tu instrumento.</li>
          </ul>
          <form v-if="isAdmin" class="row" @submit.prevent="upload(p)">
            <input ref="fileInput" type="file" accept="application/pdf" required />
            <select v-model="scoreInstrument">
              <option value="">Clasificar con IA / general</option>
              <option v-for="i in instruments" :key="i.id" :value="i.id">{{ i.id }}</option>
            </select>
            <button class="primary">Subir PDF</button>
          </form>
        </div>
      </li>
      <li v-if="!pieces?.length" class="muted">Sin obras todavía.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/repertoire`, { headers })
const { data: ins } = await useFetch<any>('/api/instruments')
const pieces = computed(() => data.value?.data as any[])
const instruments = computed(() => ins.value?.data as any[])
const title = ref(''),
  composer = ref(''),
  error = ref(''),
  info = ref(''),
  open = ref(''),
  scores = ref<any[]>([]),
  scoreInstrument = ref('')
const fileInput = ref<HTMLInputElement[] | HTMLInputElement>()

async function add() {
  await $fetch(`/api/groups/${id}/repertoire`, {
    method: 'POST',
    body: { title: title.value, composer: composer.value || undefined },
  })
  title.value = composer.value = ''
  await refresh()
}
async function load(p: any) {
  scores.value = (await $fetch<any>(`/api/groups/${id}/repertoire/${p.id}/scores`)).data
}
async function toggle(p: any) {
  open.value = open.value === p.id ? '' : p.id
  if (open.value) await load(p)
}
async function upload(p: any) {
  error.value = ''
  const input = Array.isArray(fileInput.value) ? fileInput.value[0] : fileInput.value
  const file = input?.files?.[0]
  if (!file) return
  const form = new FormData()
  form.append('file', file)
  if (scoreInstrument.value) form.append('instrumentId', scoreInstrument.value)
  else form.append('autoClassify', 'true')
  try {
    const r = await $fetch<any>(`/api/groups/${id}/repertoire/${p.id}/scores`, {
      method: 'POST',
      body: form,
    })
    info.value = r.data.classification
      ? r.data.instrumentId
        ? `Clasificada como ${r.data.instrumentId} (${Math.round(r.data.classification.confidence * 100)} %). Puedes corregirla.`
        : 'No se pudo identificar el instrumento: queda como general.'
      : ''
    if (input) input.value = ''
    await load(p)
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function removeScore(p: any, s: any) {
  await $fetch(`/api/groups/${id}/repertoire/${p.id}/scores/${s.id}`, { method: 'DELETE' })
  await load(p)
}
</script>
