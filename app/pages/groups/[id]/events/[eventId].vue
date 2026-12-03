<template>
  <div v-if="ev">
    <NuxtLink :to="`/groups/${id}`" class="muted">← Calendario</NuxtLink>
    <h2>{{ ev.title }} <span v-if="ev.cancelledAt" class="badge red">Cancelado</span></h2>
    <p class="muted">
      {{ new Date(ev.startsAt).toLocaleString('es-ES') }} · {{ ev.locality || 'Sin lugar' }}
    </p>
    <p v-if="ev.description">{{ ev.description }}</p>

    <h3>Músicos convocados ({{ ev.players.length }})</h3>
    <table>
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
          <td>{{ p.displayName }}</td>
          <td>{{ p.mainInstrumentId || '—' }}</td>
          <td>
            {{
              p.forecast === 'confirmed'
                ? '✔ Confirma'
                : p.forecast === 'declined'
                  ? '✘ Rechaza'
                  : 'Pendiente'
            }}
          </td>
          <td>{{ p.declineReason || '' }}</td>
          <td v-if="isAdmin">
            <button :class="{ on: p.attended === true }" @click="mark(p, true)">Presente</button>
            <button :class="{ on: p.attended === false }" @click="mark(p, false)">Ausente</button>
          </td>
        </tr>
      </tbody>
    </table>
    <button v-if="isAdmin && !ev.cancelledAt" class="danger" @click="cancel">
      Cancelar evento
    </button>

    <StageEditor v-if="isAdmin" :group-id="id" :event-id="eventId" :players="ev.players" />

    <div
      v-if="myPlayer && !ev.cancelledAt"
      class="card"
      style="margin-top: 1rem"
      data-testid="rsvp"
    >
      <h3>Mi respuesta</h3>
      <div class="row">
        <button :class="{ on: choice === 'confirmed' }" @click="choice = 'confirmed'">Voy</button>
        <button :class="{ on: choice === 'declined' }" @click="choice = 'declined'">No voy</button>
      </div>
      <label v-if="choice === 'declined'"
        >Motivo de la ausencia<input v-model="reason" placeholder="Trabajo, enfermedad, viaje…"
      /></label>
      <div v-for="q in blockQuestions" :key="q.id" class="question">
        <strong>{{ q.title }}</strong>
        <div v-if="q.options.length">
          <label v-for="o in q.options" :key="o" class="opt">
            <input
              :type="q.multiselect ? 'checkbox' : 'radio'"
              :name="q.id"
              :checked="ans[q.id]?.answers.includes(o)"
              @change="pick(q, o)"
            />
            {{ o }}
          </label>
        </div>
        <input v-else v-model="free[q.id]" placeholder="Tu respuesta" />
        <input v-if="q.allowNotes" v-model="notes[q.id]" placeholder="Notas (opcional)" />
      </div>
      <button class="primary" :disabled="!choice" @click="sendRsvp">Guardar respuesta</button>
      <p v-if="rsvpMsg" class="muted">{{ rsvpMsg }}</p>
    </div>

    <div v-if="ev.questions.length && isAdmin" class="card" style="margin-top: 1rem">
      <h3>Respuestas a las preguntas</h3>
      <table>
        <thead>
          <tr>
            <th>Músico</th>
            <th v-for="q in ev.questions" :key="q.id">{{ q.title }}</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="p in ev.players" :key="p.id">
            <td>{{ p.displayName }}</td>
            <td v-for="q in ev.questions" :key="q.id">{{ answerText(p, q) }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <div v-if="!ev.cancelledAt" class="card" style="margin-top: 1rem">
      <h3>Registrar mi asistencia</h3>
      <div class="row">
        <button v-if="ev.lat !== null" @click="geoCheckin">📍 Check-in por ubicación</button>
        <input v-model="token" placeholder="Código QR" />
        <button @click="qrCheckin">Check-in por QR</button>
      </div>
      <p v-if="msg" class="muted">{{ msg }}</p>
      <template v-if="isAdmin">
        <button @click="loadQr">Mostrar QR del evento</button>
        <img v-if="qr" :src="qr" alt="QR del evento" />
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ group: any }>()
const route = useRoute()
const id = route.params.id as string
const eventId = route.params.eventId as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/events/${eventId}`, { headers })
const ev = computed(() => data.value?.data)
const token = ref(''),
  msg = ref(''),
  qr = ref('')
const myPlayer = computed(() =>
  ev.value?.players.find((p: any) => p.id === props.group?.membership?.id),
)
const choice = ref<'confirmed' | 'declined' | ''>('')
const reason = ref(''),
  rsvpMsg = ref('')
const ans = reactive<Record<string, { answers: string[] }>>({})
const free = reactive<Record<string, string>>({}),
  notes = reactive<Record<string, string>>({})
const blockQuestions = computed(() =>
  (ev.value?.questions ?? []).filter(
    (q: any) => q.block === (choice.value === 'confirmed' ? 'confirm' : 'decline'),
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
function pick(q: any, o: string) {
  const cur = ans[q.id]?.answers ?? []
  ans[q.id] = {
    answers: q.multiselect ? (cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o]) : [o],
  }
}
async function sendRsvp() {
  rsvpMsg.value = ''
  const answers = blockQuestions.value
    .map((q: any) => ({
      questionId: q.id,
      answers: q.options.length ? (ans[q.id]?.answers ?? []) : free[q.id] ? [free[q.id]] : [],
      note: notes[q.id] || undefined,
    }))
    .filter((a: any) => a.answers.length || a.note)
  try {
    await $fetch(`/api/groups/${id}/events/${eventId}/rsvp`, {
      method: 'PUT',
      body: {
        forecast: choice.value,
        declineReason: choice.value === 'declined' ? reason.value : undefined,
        answers,
      },
    })
    rsvpMsg.value = '✔ Respuesta guardada'
    await refresh()
  } catch (e) {
    rsvpMsg.value = errorMessage(e)
  }
}
const answerText = (p: any, q: any) =>
  (p.answers ?? []).find((a: any) => a.questionId === q.id)?.answers.join(', ') || '—'

async function checkin(body: any) {
  try {
    await $fetch(`/api/groups/${id}/events/${eventId}/checkin`, { method: 'POST', body })
    msg.value = '✔ Asistencia registrada'
    await refresh()
  } catch (e) {
    msg.value = errorMessage(e)
  }
}
const qrCheckin = () => checkin({ via: 'QR', token: token.value.trim() })
function geoCheckin() {
  navigator.geolocation.getCurrentPosition(
    (pos) => checkin({ via: 'GeoLoc', lat: pos.coords.latitude, lng: pos.coords.longitude }),
    () => {
      msg.value = 'No se pudo obtener tu ubicación'
    },
  )
}
async function loadQr() {
  const r = await $fetch<any>(`/api/groups/${id}/events/${eventId}/qr`)
  qr.value = r.data.dataUrl
  token.value = r.data.token
}

async function mark(p: any, attended: boolean) {
  await $fetch(`/api/groups/${id}/events/${eventId}/attendance`, {
    method: 'PUT',
    body: { membershipId: p.id, attended: p.attended === attended ? null : attended },
  })
  await refresh()
}
async function cancel() {
  if (!confirm('¿Cancelar este evento?')) return
  await $fetch(`/api/groups/${id}/events/${eventId}`, { method: 'DELETE' })
  await refresh()
}
</script>
