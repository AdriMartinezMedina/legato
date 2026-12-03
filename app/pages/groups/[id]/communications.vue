<template>
  <div>
    <div class="row between">
      <h2>Comunicación</h2>
      <button v-if="isAdmin" class="primary" @click="show = !show">Nuevo</button>
    </div>
    <form v-if="isAdmin && show" class="card" @submit.prevent="create">
      <label
        >Tipo
        <select v-model="form.format">
          <option value="post">Anuncio</option>
          <option value="survey">Encuesta</option>
        </select>
      </label>
      <label>Título<input v-model="form.title" required /></label>
      <label>Texto<textarea v-model="form.body" rows="3" /></label>
      <template v-if="form.format === 'survey'">
        <label>Opciones (una por línea, mín. 2)<textarea v-model="optionsText" rows="3" /></label>
        <label class="row"><input v-model="form.anonymous" type="checkbox" /> Anónima</label>
      </template>
      <p v-if="error" class="error">{{ error }}</p>
      <button class="primary">Publicar</button>
    </form>

    <div v-for="c in items" :key="c.id" class="card" style="margin: 1rem 0">
      <h3>
        {{ c.title }}
        <span v-if="c.format === 'survey'" class="badge">{{
          c.closed ? 'Cerrada' : 'Encuesta'
        }}</span>
      </h3>
      <p v-if="c.body">{{ c.body }}</p>
      <template v-if="c.format === 'survey'">
        <div v-for="(o, i) in c.options" :key="i" class="row">
          <button :class="{ on: c.myVote === i }" :disabled="c.closed" @click="vote(c, i)">
            {{ o }}
          </button>
          <span class="muted">{{ c.counts[i] }} votos</span>
        </div>
      </template>
      <p class="muted">{{ new Date(c.createdAt + 'Z').toLocaleString('es-ES') }}</p>
    </div>
    <p v-if="!items?.length" class="muted">Sin comunicaciones.</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/communications`, { headers })
const items = computed(() => data.value?.data as any[])
const show = ref(false),
  error = ref('')
const form = reactive({ format: 'post', title: '', body: '', anonymous: false })
const optionsText = ref('')

async function create() {
  error.value = ''
  const body: any = {
    format: form.format,
    title: form.title,
    body: form.body || undefined,
    anonymous: form.anonymous,
  }
  if (form.format === 'survey')
    body.options = optionsText.value
      .split('\n')
      .map((s) => s.trim())
      .filter(Boolean)
  try {
    await $fetch(`/api/groups/${id}/communications`, { method: 'POST', body })
    show.value = false
    form.title = form.body = optionsText.value = ''
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function vote(c: any, optionIdx: number) {
  try {
    await $fetch(`/api/groups/${id}/communications/${c.id}/vote`, {
      method: 'PUT',
      body: { optionIdx },
    })
    await refresh()
  } catch (e) {
    alert(errorMessage(e))
  }
}
</script>
