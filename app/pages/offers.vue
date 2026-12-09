<template>
  <div class="page">
    <PageHeader
      title="Bolsa de músicos"
      subtitle="Vacantes abiertas en otras agrupaciones. Postúlate con un mensaje opcional."
    />

    <div class="field" style="max-width: 320px">
      <label for="o-instrument">Instrumento</label>
      <select id="o-instrument" v-model="instrument">
        <option value="">Todos los instrumentos</option>
        <option v-for="i in instruments" :key="i.id" :value="i.id">
          {{ instrumentLabel(i.id) }}
        </option>
      </select>
    </div>

    <div v-if="offers?.length" class="offers">
      <article v-for="o in offers" :key="o.id" class="card stack">
        <div class="stack-sm" style="gap: 4px">
          <div class="row between">
            <h2 class="card__title">{{ o.title }}</h2>
            <span class="badge badge--brand">{{
              o.instrumentId ? instrumentLabel(o.instrumentId) : 'Cualquier instrumento'
            }}</span>
          </div>
          <p class="muted row">
            <AppIcon name="users" :size="16" />{{ o.groupName }}
            <template v-if="o.locality"><AppIcon name="pin" :size="16" />{{ o.locality }}</template>
          </p>
        </div>
        <p v-if="o.description" class="pre">{{ o.description }}</p>
        <p v-if="done.has(o.id)" class="notice notice--success">
          <AppIcon name="check" />Candidatura enviada.
        </p>
        <form v-else class="inline-form" @submit.prevent="apply(o)">
          <div class="field">
            <label :for="`msg-${o.id}`" class="sr-only">Mensaje para {{ o.groupName }}</label>
            <input :id="`msg-${o.id}`" v-model="messages[o.id]" placeholder="Mensaje (opcional)" />
          </div>
          <button class="btn btn--primary"><AppIcon name="send" />Postularme</button>
        </form>
        <p v-if="errors[o.id]" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ errors[o.id] }}
        </p>
      </article>
    </div>
    <EmptyState
      v-else
      icon="briefcase"
      title="No hay vacantes abiertas"
      :text="
        instrument
          ? 'Prueba con otro instrumento o vuelve más adelante.'
          : 'Vuelve más adelante: las agrupaciones publican aquí sus vacantes.'
      "
    />
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const instrument = ref('')
const { data } = await useFetch<Api<PublicOffer[]>>('/api/offers', {
  headers,
  query: computed(() => ({ instrumentId: instrument.value || undefined })),
})
const { data: ins } = await useFetch<Api<Instrument[]>>('/api/instruments')
const offers = computed(() => data.value?.data)
const instruments = computed(() => ins.value?.data)
const messages = reactive<Record<string, string>>({}),
  errors = reactive<Record<string, string>>({})
const done = reactive(new Set<string>())

async function apply(o: PublicOffer) {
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

<style scoped>
.offers {
  display: grid;
  gap: var(--space-4);
}
@media (min-width: 900px) {
  .offers {
    grid-template-columns: 1fr 1fr;
    align-items: start;
  }
}
</style>
