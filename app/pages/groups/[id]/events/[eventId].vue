<template>
  <div v-if="ev" class="page">
    <PageHeader :crumbs="[{ label: 'Agenda', to: `/groups/${id}` }, { label: ev.title }]">
      <template #title>
        {{ ev.title }}
        <span v-if="ev.cancelledAt" class="badge badge--danger" style="vertical-align: 6px"
          >Cancelado</span
        >
        <span
          v-else
          :class="['badge', ev.type === 'performance' && 'badge--brass']"
          style="vertical-align: 6px"
          >{{ EVENT_TYPE[ev.type] }}</span
        >
      </template>
      <template #subtitle>
        <span class="meta">
          <span><AppIcon name="calendar" :size="16" />{{ fmtLongDay(ev.startsAt) }}</span>
          <span
            ><AppIcon name="clock" :size="16" />{{ fmtTime(ev.startsAt)
            }}<template v-if="ev.endsAt"> – {{ fmtTime(ev.endsAt) }}</template></span
          >
          <span><AppIcon name="pin" :size="16" />{{ ev.locality || 'Sin lugar' }}</span>
        </span>
      </template>
    </PageHeader>

    <div class="event">
      <aside class="event__side stack">
        <section v-if="myPlayer && !ev.cancelledAt" class="card stack" data-testid="rsvp">
          <h2 class="card__title">Mi respuesta</h2>
          <div class="seg seg--block" role="group" aria-label="Mi respuesta">
            <button
              type="button"
              class="yes"
              :aria-pressed="choice === 'confirmed'"
              @click="choice = 'confirmed'"
            >
              <AppIcon name="check" :size="16" />Voy
            </button>
            <button
              type="button"
              class="no"
              :aria-pressed="choice === 'declined'"
              @click="choice = 'declined'"
            >
              <AppIcon name="x" :size="16" />No voy
            </button>
          </div>
          <div v-if="choice === 'declined'" class="field">
            <label for="rsvp-reason">Motivo de la ausencia</label>
            <input id="rsvp-reason" v-model="reason" placeholder="Trabajo, enfermedad, viaje…" />
          </div>
          <fieldset v-for="q in blockQuestions" :key="q.id" class="question">
            <legend>{{ q.title }}</legend>
            <template v-if="q.options.length">
              <label v-for="o in q.options" :key="o" class="check">
                <input
                  :type="q.multiselect ? 'checkbox' : 'radio'"
                  :name="q.id"
                  :checked="ans[q.id]?.answers.includes(o)"
                  @change="pick(q, o)"
                />
                {{ o }}
              </label>
            </template>
            <input
              v-else
              v-model="free[q.id]"
              class="input"
              placeholder="Tu respuesta"
              :aria-label="q.title"
            />
            <input
              v-if="q.allowNotes"
              v-model="notes[q.id]"
              class="input"
              placeholder="Notas (opcional)"
              :aria-label="`Notas sobre ${q.title}`"
            />
          </fieldset>
          <button type="button" class="btn btn--primary" :disabled="!choice" @click="sendRsvp">
            Guardar respuesta
          </button>
          <p
            v-if="rsvpMsg"
            :class="['notice', rsvpErr ? 'notice--danger' : 'notice--success']"
            role="status"
          >
            <AppIcon :name="rsvpErr ? 'alert' : 'check'" />{{ rsvpMsg }}
          </p>
        </section>

        <section v-if="!ev.cancelledAt" class="card stack">
          <h2 class="card__title">Registrar asistencia</h2>
          <button v-if="ev.lat !== null" type="button" class="btn" @click="geoCheckin">
            <AppIcon name="pin" />Check-in por ubicación
          </button>
          <form class="inline-form" @submit.prevent="qrCheckin">
            <div class="field">
              <label for="qr-token">Código QR</label>
              <input id="qr-token" v-model="token" autocomplete="off" />
            </div>
            <button class="btn"><AppIcon name="qr" />Check-in por QR</button>
          </form>
          <p
            v-if="msg"
            :class="['notice', msgErr ? 'notice--danger' : 'notice--success']"
            role="status"
          >
            <AppIcon :name="msgErr ? 'alert' : 'check'" />{{ msg }}
          </p>
          <template v-if="isAdmin">
            <button v-if="!qr" type="button" class="btn btn--ghost" @click="loadQr">
              <AppIcon name="qr" />Mostrar QR del evento
            </button>
            <figure v-else class="qr">
              <img :src="qr" alt="QR del evento para pasar lista" width="240" height="240" />
              <figcaption class="muted">Los músicos lo escanean al llegar.</figcaption>
            </figure>
          </template>
        </section>
      </aside>

      <div class="event__main stack">
        <p v-if="ev.description" class="pre card">{{ ev.description }}</p>
        <div class="tabs" role="tablist" aria-label="Detalle del evento">
          <button
            v-for="t in tabs"
            :id="`tab-${t.key}`"
            :key="t.key"
            type="button"
            role="tab"
            :aria-selected="tab === t.key"
            :aria-controls="`panel-${t.key}`"
            :tabindex="tab === t.key ? 0 : -1"
            @click="tab = t.key"
          >
            {{ t.label }}
          </button>
        </div>

        <section
          v-show="tab === 'call'"
          id="panel-call"
          role="tabpanel"
          aria-labelledby="tab-call"
          class="stack"
        >
          <div class="summary">
            <span class="badge badge--success">{{ count('confirmed') }} van</span>
            <span class="badge badge--danger">{{ count('declined') }} no van</span>
            <span class="badge"
              >{{ ev.players.length - count('confirmed') - count('declined') }} sin responder</span
            >
          </div>
          <div class="table-wrap">
            <table class="rtable">
              <caption class="sr-only">
                Músicos convocados ({{
                  ev.players.length
                }})
              </caption>
              <thead>
                <tr>
                  <th>Músico</th>
                  <th>Instrumento</th>
                  <th>Previsión</th>
                  <th>Motivo</th>
                  <th v-if="isAdmin">Asistencia</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in ev.players" :key="p.id">
                  <td class="primary-cell">
                    <span class="row" style="flex-wrap: nowrap">
                      <MemberAvatar
                        :name="p.displayName"
                        :instrument="p.mainInstrumentId"
                        size="sm"
                      />
                      {{ p.displayName }}
                    </span>
                  </td>
                  <td data-label="Instrumento">{{ instrumentLabel(p.mainInstrumentId) || '—' }}</td>
                  <td data-label="Previsión">
                    <span v-if="p.forecast === 'confirmed'" class="badge badge--success"
                      >Confirma</span
                    >
                    <span v-else-if="p.forecast === 'declined'" class="badge badge--danger"
                      >No va</span
                    >
                    <span v-else class="badge">Pendiente</span>
                  </td>
                  <td data-label="Motivo" class="muted">{{ p.declineReason || '—' }}</td>
                  <td v-if="isAdmin" data-label="Asistencia">
                    <div class="seg" role="group" :aria-label="`Asistencia de ${p.displayName}`">
                      <button
                        type="button"
                        class="yes"
                        :aria-pressed="p.attended === true"
                        @click="mark(p, true)"
                      >
                        Presente
                      </button>
                      <button
                        type="button"
                        class="no"
                        :aria-pressed="p.attended === false"
                        @click="mark(p, false)"
                      >
                        Ausente
                      </button>
                    </div>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          v-if="hasAnswers"
          v-show="tab === 'answers'"
          id="panel-answers"
          role="tabpanel"
          aria-labelledby="tab-answers"
        >
          <div class="table-wrap" tabindex="0" aria-label="Respuestas a las preguntas">
            <table>
              <thead>
                <tr>
                  <th>Músico</th>
                  <th v-for="q in ev.questions" :key="q.id">{{ q.title }}</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="p in ev.players" :key="p.id">
                  <td style="white-space: nowrap">{{ p.displayName }}</td>
                  <td v-for="q in ev.questions" :key="q.id">{{ answerText(p, q) }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>

        <section
          v-if="isAdmin"
          v-show="tab === 'stage'"
          id="panel-stage"
          role="tabpanel"
          aria-labelledby="tab-stage"
        >
          <StageEditor :group-id="id" :event-id="eventId" :players="ev.players" />
        </section>
      </div>

      <div v-if="isAdmin && !ev.cancelledAt" class="event__danger">
        <button type="button" class="btn btn--danger" @click="cancel">
          <AppIcon name="ban" />Cancelar evento
        </button>
      </div>
    </div>
  </div>
  <EmptyState
    v-else
    icon="calendar"
    title="Evento no encontrado"
    text="Puede que se haya borrado o que el enlace no sea correcto."
  >
    <NuxtLink :to="`/groups/${id}`" class="btn btn--primary">Volver a la agenda</NuxtLink>
  </EmptyState>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail }>()
const route = useRoute()
const id = route.params.id as string
const eventId = route.params.eventId as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const { ask } = useUi()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<EventDetail>>(`/api/groups/${id}/events/${eventId}`, {
  headers,
})
const ev = computed(() => data.value?.data)
const hasAnswers = computed(() => isAdmin.value && !!ev.value?.questions.length)
const tabs = computed(() => [
  { key: 'call', label: `Convocatoria (${ev.value?.players.length ?? 0})` },
  ...(hasAnswers.value ? [{ key: 'answers', label: 'Respuestas' }] : []),
  ...(isAdmin.value ? [{ key: 'stage', label: 'Plano' }] : []),
])
const tab = ref('call')
const count = (f: string) => ev.value?.players.filter((p) => p.forecast === f).length ?? 0

const token = ref(''),
  msg = ref(''),
  msgErr = ref(false),
  qr = ref('')
const myPlayer = computed(() => ev.value?.players.find((p) => p.id === props.group?.membership?.id))
const choice = ref<'confirmed' | 'declined' | ''>('')
const reason = ref(''),
  rsvpMsg = ref(''),
  rsvpErr = ref(false)
const ans = reactive<Record<string, { answers: string[] }>>({})
const free = reactive<Record<string, string>>({}),
  notes = reactive<Record<string, string>>({})
const blockQuestions = computed(() =>
  (ev.value?.questions ?? []).filter(
    (q) => q.block === (choice.value === 'confirmed' ? 'confirm' : 'decline'),
  ),
)
watchEffect(() => {
  const p = myPlayer.value
  if (!p || choice.value) return
  choice.value = p.forecast ?? ''
  reason.value = p.declineReason ?? ''
  for (const a of p.answers ?? []) {
    ans[a.questionId] = { answers: a.answers }
    notes[a.questionId] = a.note ?? ''
    free[a.questionId] = a.answers[0] ?? ''
  }
})
function pick(q: EventQuestion, o: string) {
  const cur = ans[q.id]?.answers ?? []
  ans[q.id] = {
    answers: q.multiselect ? (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]) : [o],
  }
}
async function sendRsvp() {
  rsvpMsg.value = ''
  const answers = blockQuestions.value
    .map((q) => ({
      questionId: q.id,
      answers: q.options.length ? (ans[q.id]?.answers ?? []) : free[q.id] ? [free[q.id]] : [],
      note: notes[q.id] || undefined,
    }))
    .filter((a) => a.answers.length || a.note)
  try {
    await $fetch(`/api/groups/${id}/events/${eventId}/rsvp`, {
      method: 'PUT',
      body: {
        forecast: choice.value,
        declineReason: choice.value === 'declined' ? reason.value : undefined,
        answers,
      },
    })
    rsvpErr.value = false
    rsvpMsg.value = 'Respuesta guardada.'
    await refresh()
  } catch (e) {
    rsvpErr.value = true
    rsvpMsg.value = errorMessage(e)
  }
}
const answerText = (p: EventPlayer, q: EventQuestion) =>
  (p.answers ?? []).find((a) => a.questionId === q.id)?.answers.join(', ') || '—'

async function checkin(
  body: { via: 'QR'; token: string } | { via: 'GeoLoc'; lat: number; lng: number },
) {
  try {
    await $fetch(`/api/groups/${id}/events/${eventId}/checkin`, { method: 'POST', body })
    msgErr.value = false
    msg.value = 'Asistencia registrada.'
    await refresh()
  } catch (e) {
    msgErr.value = true
    msg.value = errorMessage(e)
  }
}
const qrCheckin = () => checkin({ via: 'QR', token: token.value.trim() })
function geoCheckin() {
  navigator.geolocation.getCurrentPosition(
    (pos) => checkin({ via: 'GeoLoc', lat: pos.coords.latitude, lng: pos.coords.longitude }),
    () => {
      msgErr.value = true
      msg.value = 'No se pudo obtener tu ubicación.'
    },
  )
}
async function loadQr() {
  const r = await $fetch<Api<{ dataUrl: string; token: string }>>(
    `/api/groups/${id}/events/${eventId}/qr`,
  )
  qr.value = r.data.dataUrl
  token.value = r.data.token
}

async function mark(p: EventPlayer, attended: boolean) {
  await $fetch(`/api/groups/${id}/events/${eventId}/attendance`, {
    method: 'PUT',
    body: { membershipId: p.id, attended: p.attended === attended ? null : attended },
  })
  await refresh()
}
async function cancel() {
  const ok = await ask({
    title: '¿Cancelar este evento?',
    message: 'Se avisará a los músicos convocados de que el evento queda cancelado.',
    confirmLabel: 'Cancelar evento',
    cancelLabel: 'Volver',
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/groups/${id}/events/${eventId}`, { method: 'DELETE' })
  await refresh()
}
</script>

<style scoped>
.meta {
  display: flex;
  gap: var(--space-1) var(--space-4);
  flex-wrap: wrap;
}
.meta > span {
  display: inline-flex;
  gap: 6px;
  align-items: center;
}
.event {
  display: grid;
  gap: var(--space-5);
  grid-template-areas: 'side' 'main' 'danger';
  grid-template-columns: minmax(0, 1fr);
}
.event__side {
  grid-area: side;
  align-content: start;
}
.event__main {
  grid-area: main;
  align-content: start;
}
.event__danger {
  grid-area: danger;
}
@media (min-width: 1024px) {
  .event {
    grid-template-columns: minmax(0, 1fr) 340px;
    grid-template-areas: 'main side' 'main danger';
    grid-template-rows: auto 1fr;
    align-items: start;
  }
}
.summary {
  display: flex;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.question {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-1);
}
.question legend {
  font-weight: 600;
  font-size: 14px;
  margin-bottom: var(--space-1);
  padding: 0;
}
.qr {
  margin: 0;
  display: grid;
  justify-items: center;
  gap: var(--space-2);
}
.qr img {
  border-radius: var(--radius-md);
  background: #fff;
  padding: 8px;
}
</style>
