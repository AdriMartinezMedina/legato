<template>
  <div>
    <h1>Bolsa de músicos</h1>
    <select v-model="instrument">
      <option value="">Todos los instrumentos</option>
      <option v-for="i in instruments" :key="i.id" :value="i.id">{{ i.id }}</option>
    </select>
    <div v-for="o in offers" :key="o.id" class="card" style="margin: 1rem 0">
      <h3>
        {{ o.title }} <span class="badge">{{ o.instrumentId || 'cualquiera' }}</span>
      </h3>
      <p class="muted">{{ o.groupName }} · {{ o.locality || '—' }}</p>
      <p v-if="o.description">{{ o.description }}</p>
      <div class="row">
        <input v-model="messages[o.id]" placeholder="Mensaje (opcional)" />
        <button class="primary" :disabled="done.has(o.id)" @click="apply(o)">
          {{ done.has(o.id) ? 'Enviada' : 'Postularme' }}
        </button>
      </div>
      <p v-if="errors[o.id]" class="error">{{ errors[o.id] }}</p>
    </div>
    <p v-if="!offers?.length" class="muted">No hay vacantes abiertas.</p>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const instrument = ref('')
const { data } = await useFetch<any>('/api/offers', {
  headers,
  query: computed(() => ({ instrumentId: instrument.value || undefined })),
})
const { data: ins } = await useFetch<any>('/api/instruments')
const offers = computed(() => data.value?.data as any[])
const instruments = computed(() => ins.value?.data as any[])
const messages = reactive<Record<string, string>>({}),
  errors = reactive<Record<string, string>>({})
const done = reactive(new Set<string>())

async function apply(o: any) {
  errors[o.id] = ''
  try {
    await $fetch(`/api/offers/${o.id}/apply`, {
      method: 'POST',
      body: { message: messages[o.id] || undefined },
    })
    done.add(o.id)
  } catch (e) {
    errors[o.id] = errorMessage(e)
  }
}
</script>
