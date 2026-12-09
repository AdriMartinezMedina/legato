<template>
  <div class="page">
    <PageHeader title="Agenda" subtitle="Ensayos y actuaciones de la agrupación.">
      <template v-if="isAdmin" #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="openForm">
          <AppIcon name="plus" />Nuevo evento
        </button>
      </template>
    </PageHeader>

    <section v-if="next" class="card next" aria-labelledby="next-title">
      <DateTile :date="next.startsAt" :type="next.type" />
      <div class="grow stack-sm">
        <p class="overline">Próximo evento</p>
        <h2 id="next-title" class="next__title">
          <NuxtLink :to="`/groups/${id}/events/${next.id}`">{{ next.title }}</NuxtLink>
          <span :class="['badge', next.type === 'performance' && 'badge--brass']">{{
            EVENT_TYPE[next.type]
          }}</span>
        </h2>
        <p class="event-row__meta">
          <span><AppIcon name="clock" :size="16" />{{ fmtDateTime(next.startsAt) }}</span>
          <span><AppIcon name="pin" :size="16" />{{ next.locality || 'Sin lugar' }}</span>
        </p>
        <div class="att" aria-hidden="true">
          <span :style="{ width: pct(next, 'confirmed') }" />
          <span :style="{ width: pct(next, 'declined') }" />
        </div>
        <p class="legend">
          <span class="l-yes"><i />{{ next.confirmed }} van</span>
          <span class="l-no"><i />{{ next.declined }} no van</span>
          <span><i />{{ next.pending }} sin responder</span>
        </p>
      </div>
      <div v-if="next.invited" class="next__rsvp">
        <NuxtLink
          v-if="next.questionCount"
          :to="`/groups/${id}/events/${next.id}`"
          class="btn btn--primary"
          >Responder</NuxtLink
        >
        <RsvpToggle
          v-else
          :model-value="next.myForecast"
          :label="`Mi respuesta a ${next.title}`"
          @choose="(v) => next && answer(next, v)"
        />
      </div>
    </section>

    <template v-if="events?.length">
      <section v-for="m in months" :key="m.key" class="stack-sm">
        <h2 class="overline month">{{ m.label }}</h2>
        <ul class="list">
          <li
            v-for="e in m.items"
            :key="e.id"
            :class="['event-row', e.cancelledAt && 'event-row--cancelled']"
          >
            <DateTile :date="e.startsAt" :type="e.type" />
            <div class="event-row__body">
              <div class="event-row__title">
                <NuxtLink :to="`/groups/${id}/events/${e.id}`" class="event-link">{{
                  e.title
                }}</NuxtLink>
                <span v-if="e.cancelledAt" class="badge badge--danger">Cancelado</span>
                <span v-else :class="['badge', e.type === 'performance' && 'badge--brass']">{{
                  EVENT_TYPE[e.type]
                }}</span>
              </div>
              <p class="event-row__meta">
                <span><AppIcon name="clock" :size="16" />{{ fmtTime(e.startsAt) }}</span>
                <span><AppIcon name="pin" :size="16" />{{ e.locality || 'Sin lugar' }}</span>
                <span class="counts" :aria-label="countsLabel(e)">
                  <span class="text-success"
                    ><AppIcon name="check" :size="14" />{{ e.confirmed }}</span
                  >
                  <span class="text-danger"><AppIcon name="x" :size="14" />{{ e.declined }}</span>
                  <span><AppIcon name="clock" :size="14" />{{ e.pending }}</span>
                </span>
              </p>
            </div>
            <div v-if="e.invited && !e.cancelledAt" class="event-row__rsvp">
              <NuxtLink
                v-if="e.questionCount"
                :to="`/groups/${id}/events/${e.id}`"
                class="btn btn--sm"
                >Responder ({{ e.questionCount }}
                {{ e.questionCount === 1 ? 'pregunta' : 'preguntas' }})</NuxtLink
              >
              <RsvpToggle
                v-else
                :model-value="e.myForecast"
                :label="`Mi respuesta a ${e.title}`"
                @choose="(v) => answer(e, v)"
              />
            </div>
          </li>
        </ul>
      </section>
    </template>
    <EmptyState
      v-else
      icon="calendar"
      title="No hay eventos próximos"
      :text="
        isAdmin
          ? 'Crea un ensayo o una actuación; avisaremos a los músicos para que confirmen.'
          : 'Cuando la dirección convoque un ensayo o una actuación aparecerá aquí.'
      "
    >
      <button v-if="isAdmin" type="button" class="btn btn--primary" @click="openForm">
        <AppIcon name="plus" />Nuevo evento
      </button>
    </EmptyState>

    <button v-if="isAdmin" type="button" class="fab" @click="openForm">
      <AppIcon name="plus" />Nuevo evento
    </button>

    <AppDialog
      v-model:open="showForm"
      title="Nuevo evento"
      description="Se avisará a todos los músicos para que confirmen asistencia."
      size="wide"
      form
      @submit="create"
    >
      <fieldset class="fs">
        <legend class="overline">Datos del evento</legend>
        <div class="form-grid">
          <div class="field">
            <label for="ev-type">Tipo</label>
            <select id="ev-type" v-model="form.type">
              <option value="practice">Ensayo</option>
              <option value="performance">Actuación</option>
              <option value="other">Otro</option>
            </select>
          </div>
          <div class="field">
            <label for="ev-title">Título</label>
            <input id="ev-title" v-model="form.title" required placeholder="Ensayo general" />
          </div>
          <div class="field">
            <label for="ev-start">Inicio</label>
            <input id="ev-start" v-model="form.startsAt" type="datetime-local" required />
          </div>
          <div class="field">
            <label for="ev-end">Fin <span class="muted">(opcional)</span></label>
            <input id="ev-end" v-model="form.endsAt" type="datetime-local" />
          </div>
          <div class="field span-2">
            <label for="ev-place">Lugar</label>
            <input id="ev-place" v-model="form.locality" placeholder="Local de ensayo" />
          </div>
        </div>
      </fieldset>
      <fieldset class="fs">
        <legend class="overline">Repetición</legend>
        <div class="form-grid">
          <div class="field">
            <label for="ev-repeat">Repetir</label>
            <select id="ev-repeat" v-model="repeat.frequency">
              <option value="">No</option>
              <option value="weekly">Semanal</option>
              <option value="biweekly">Quincenal</option>
              <option value="monthly">Mensual</option>
            </select>
          </div>
          <div v-if="repeat.frequency" class="field">
            <label for="ev-until">Hasta</label>
            <input id="ev-until" v-model="repeat.until" type="datetime-local" required />
          </div>
        </div>
      </fieldset>
      <fieldset class="fs">
        <legend class="overline">Preguntas personalizadas ({{ questions.length }})</legend>
        <p class="muted">Por ejemplo, el menú de una comida o si necesitas transporte.</p>
        <div v-for="(q, i) in questions" :key="i" class="card card--soft stack">
          <div class="form-grid">
            <div class="field">
              <label :for="`q-block-${i}`">Cuándo se pregunta</label>
              <select :id="`q-block-${i}`" v-model="q.block">
                <option value="confirm">Al confirmar</option>
                <option value="decline">Al rechazar</option>
              </select>
            </div>
            <div class="field">
              <label :for="`q-title-${i}`">Pregunta</label>
              <input :id="`q-title-${i}`" v-model="q.title" required />
            </div>
            <div class="field span-2">
              <label :for="`q-opts-${i}`">Respuestas</label>
              <input :id="`q-opts-${i}`" v-model="q.options" :aria-describedby="`q-hint-${i}`" />
              <span :id="`q-hint-${i}`" class="hint"
                >Separadas por comas. Déjalo vacío para respuesta libre.</span
              >
            </div>
          </div>
          <div class="row between">
            <div class="row">
              <label class="check"
                ><input v-model="q.multiselect" type="checkbox" /> Selección múltiple</label
              >
              <label class="check"
                ><input v-model="q.allowNotes" type="checkbox" /> Permitir notas</label
              >
            </div>
            <button type="button" class="btn btn--ghost btn--sm" @click="questions.splice(i, 1)">
              <AppIcon name="trash" :size="16" />Quitar
            </button>
          </div>
        </div>
        <div>
          <button
            type="button"
            class="btn btn--sm"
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
            <AppIcon name="plus" :size="16" />Añadir pregunta
          </button>
        </div>
      </fieldset>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="showForm = false">Cancelar</button>
        <button class="btn btn--primary">Crear evento</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const { ask, toast } = useUi()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<EventListItem[]>>(`/api/groups/${id}/events`, {
  headers,
})
const events = computed(() => data.value?.data)
// Próximo evento: el primero no cancelado que aún no ha empezado
const now = Date.now()
const next = computed(() => events.value?.find((e) => !e.cancelledAt && +toDate(e.startsAt) >= now))
const months = computed(() => {
  const out: { key: string; label: string; items: EventListItem[] }[] = []
  for (const e of events.value ?? []) {
    if (e === next.value) continue
    const key = e.startsAt.slice(0, 7)
    let m = out.find((x) => x.key === key)
    if (!m) out.push((m = { key, label: fmtMonthYear(e.startsAt), items: [] }))
    m.items.push(e)
  }
  return out
})
const total = (e: EventListItem) => e.confirmed + e.declined + e.pending || 1
const pct = (e: EventListItem, k: 'confirmed' | 'declined') => `${(e[k] / total(e)) * 100}%`
const countsLabel = (e: EventListItem) =>
  `${e.confirmed} van, ${e.declined} no van, ${e.pending} sin responder`

const showForm = ref(false),
  error = ref('')
const form = reactive({ type: 'practice', title: '', startsAt: '', endsAt: '', locality: '' })
const repeat = reactive({ frequency: '', until: '' })
const questions = ref<
  { block: string; title: string; options: string; multiselect: boolean; allowNotes: boolean }[]
>([])
const withSeconds = (s: string) => (s.length === 16 ? s + ':00' : s)
function openForm() {
  error.value = ''
  showForm.value = true
}

async function create() {
  error.value = ''
  const body: Record<string, unknown> = {
    type: form.type,
    title: form.title,
    startsAt: withSeconds(form.startsAt),
  }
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
    toast('Evento creado.')
  } catch (e) {
    error.value = errorMessage(e)
  }
}

async function rsvp(
  e: EventListItem,
  body: { forecast: 'confirmed' | 'declined'; declineReason?: string },
) {
  try {
    await $fetch(`/api/groups/${id}/events/${e.id}/rsvp`, { method: 'PUT', body })
    await refresh()
  } catch (err) {
    toast(errorMessage(err), true)
  }
}
async function answer(e: EventListItem, v: 'confirmed' | 'declined') {
  if (v === 'confirmed') return rsvp(e, { forecast: 'confirmed' })
  const reason = await ask({
    title: 'No voy',
    message: `${e.title} · ${fmtDateTime(e.startsAt)}`,
    confirmLabel: 'Enviar',
    input: {
      label: 'Motivo de la ausencia',
      placeholder: 'Trabajo, enfermedad, viaje…',
      hint: 'La dirección lo verá en las estadísticas de asistencia.',
    },
  })
  if (reason) rsvp(e, { forecast: 'declined', declineReason: reason })
}
</script>

<style scoped>
.next {
  display: flex;
  gap: var(--space-4);
  align-items: flex-start;
  flex-wrap: wrap;
}
.next__title {
  font-family: var(--font-display);
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
  display: flex;
  gap: var(--space-2);
  align-items: center;
  flex-wrap: wrap;
}
.next__title a {
  color: var(--ink);
}
.next .grow {
  flex: 1 1 0;
  min-width: 0;
}
.next__rsvp {
  align-self: center;
}
.month {
  padding-top: var(--space-2);
}
.event-link {
  color: var(--ink);
}
.counts {
  display: inline-flex;
  gap: var(--space-2) !important;
}
.counts > span {
  display: inline-flex;
  align-items: center;
  gap: 2px;
  font-variant-numeric: tabular-nums;
}
.fs {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
  min-width: 0;
}
.fs legend {
  padding: 0;
  margin-bottom: var(--space-3);
}
.fs .check {
  min-height: 36px;
  padding: 6px 0;
}
@media (max-width: 639px) {
  .event-row {
    flex-wrap: wrap;
    align-items: flex-start;
  }
  .event-row__body {
    flex-basis: calc(100% - 72px);
  }
  .event-row__rsvp,
  .next__rsvp {
    width: 100%;
  }
  .event-row__rsvp :deep(.seg),
  .next__rsvp :deep(.seg) {
    display: flex;
  }
  .event-row__rsvp :deep(.seg button),
  .next__rsvp :deep(.seg button) {
    flex: 1;
  }
  .event-row__rsvp .btn,
  .next__rsvp .btn {
    width: 100%;
  }
}
</style>
