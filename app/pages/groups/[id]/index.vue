<template>
  <div>
    <div class="row between">
      <h2>Ensayos y actuaciones</h2>
      <button v-if="isAdmin" class="primary" @click="showForm = !showForm">Nuevo evento</button>
    </div>

    <form v-if="showForm" class="card" @submit.prevent="create">
      <div class="grid">
        <label
          >Tipo
          <select v-model="form.type">
            <option value="practice">Ensayo</option>
            <option value="performance">Actuación</option>
            <option value="other">Otro</option>
          </select>
        </label>
        <label>Título<input v-model="form.title" required /></label>
        <label>Inicio<input v-model="form.startsAt" type="datetime-local" required /></label>
        <label>Fin<input v-model="form.endsAt" type="datetime-local" /></label>
        <label>Lugar<input v-model="form.locality" /></label>
        <label
          >Repetir
          <select v-model="repeat.frequency">
            <option value="">No</option>
            <option value="weekly">Semanal</option>
            <option value="biweekly">Quincenal</option>
            <option value="monthly">Mensual</option>
          </select>
        </label>
        <label v-if="repeat.frequency"
          >Hasta<input v-model="repeat.until" type="datetime-local" required
        /></label>
      </div>
      <details class="questions">
        <summary>Preguntas personalizadas ({{ questions.length }})</summary>
        <div v-for="(q, i) in questions" :key="i" class="card">
          <div class="grid">
            <label
              >Cuándo se pregunta
              <select v-model="q.block">
                <option value="confirm">Al confirmar</option>
                <option value="decline">Al rechazar</option>
              </select>
            </label>
            <label>Pregunta<input v-model="q.title" required /></label>
            <label
              >Respuestas (separadas por coma; vacío = texto libre)<input v-model="q.options"
            /></label>
          </div>
          <label class="inline"
            ><input v-model="q.multiselect" type="checkbox" /> Selección múltiple</label
          >
          <label class="inline"
            ><input v-model="q.allowNotes" type="checkbox" /> Permitir notas</label
          >
          <button type="button" class="link" @click="questions.splice(i, 1)">Quitar</button>
        </div>
        <button
          type="button"
          @click="
            questions.push({
              block: 'confirm',
              title: '',
              options: '',
              multiselect: false,
              allowNotes: false,
            })
          "
        >
          Añadir pregunta
        </button>
      </details>
      <p v-if="error" class="error">{{ error }}</p>
      <button class="primary">Crear</button>
    </form>

    <ul class="list">
      <li v-for="e in events" :key="e.id" :class="{ cancelled: e.cancelledAt }">
        <NuxtLink :to="`/groups/${id}/events/${e.id}`" class="grow">
          <strong>{{ e.title }}</strong>
          <span class="badge">{{ typeLabel[e.type] }}</span>
          <span v-if="e.cancelledAt" class="badge red">Cancelado</span>
          <div class="muted">
            {{ fmt(e.startsAt) }} · {{ e.locality || 'Sin lugar' }} · ✔ {{ e.confirmed }} ✘
            {{ e.declined }} ? {{ e.pending }}
          </div>
        </NuxtLink>
        <div v-if="e.invited && !e.cancelledAt" class="row">
          <NuxtLink v-if="e.questionCount" :to="`/groups/${id}/events/${e.id}`" class="badge"
            >Responder ({{ e.questionCount }} preguntas)</NuxtLink
          >
          <template v-else>
            <button :class="{ on: e.myForecast === 'confirmed' }" @click="confirm(e)">Voy</button>
            <button :class="{ on: e.myForecast === 'declined' }" @click="decline(e)">No voy</button>
          </template>
        </div>
      </li>
      <li v-if="!events?.length" class="muted">No hay eventos próximos.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/events`, { headers })
const events = computed(() => data.value?.data as any[])
const typeLabel: Record<string, string> = {
  practice: 'Ensayo',
  performance: 'Actuación',
  other: 'Otro',
}
const fmt = (s: string) =>
  new Date(s).toLocaleString('es-ES', { dateStyle: 'medium', timeStyle: 'short' })

const showForm = ref(false),
  error = ref('')
const form = reactive({ type: 'practice', title: '', startsAt: '', endsAt: '', locality: '' })
const repeat = reactive({ frequency: '', until: '' })
const questions = ref<any[]>([])
const withSeconds = (s: string) => (s.length === 16 ? s + ':00' : s)

async function create() {
  error.value = ''
  const body: any = { type: form.type, title: form.title, startsAt: withSeconds(form.startsAt) }
  if (form.endsAt) body.endsAt = withSeconds(form.endsAt)
  if (form.locality) body.locality = form.locality
  if (repeat.frequency)
    body.repeat = { frequency: repeat.frequency, until: withSeconds(repeat.until) }
  if (questions.value.length) {
    body.questions = questions.value.map((q) => ({
      block: q.block,
      title: q.title,
      multiselect: q.multiselect,
      allowNotes: q.allowNotes,
      options: String(q.options)
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    }))
  }
  try {
    await $fetch(`/api/groups/${id}/events`, { method: 'POST', body })
    showForm.value = false
    form.title = ''
    questions.value = []
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}

async function rsvp(e: any, body: any) {
  try {
    await $fetch(`/api/groups/${id}/events/${e.id}/rsvp`, { method: 'PUT', body })
    await refresh()
  } catch (err) {
    alert(errorMessage(err))
  }
}
const confirm = (e: any) => rsvp(e, { forecast: 'confirmed' })
function decline(e: any) {
  const reason = prompt('Motivo de la ausencia (trabajo, enfermedad, viaje…)')
  if (reason) rsvp(e, { forecast: 'declined', declineReason: reason })
}
</script>
