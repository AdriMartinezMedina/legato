<template>
  <div class="stack">
    <div v-if="loading" class="stack-sm" aria-busy="true">
      <div class="skeleton" style="height: 52px" />
      <div class="skeleton" style="height: 52px" />
    </div>
    <ul v-else-if="scores.length" class="rows">
      <li v-for="s in scores" :key="s.id">
        <AppIcon name="file" />
        <a
          class="grow truncate"
          :href="`/api/groups/${groupId}/repertoire/${piece.id}/scores/${s.id}`"
          >{{ s.filename }}</a
        >
        <span class="badge">{{
          s.instrumentId ? instrumentLabel(s.instrumentId) : 'General'
        }}</span>
        <button
          v-if="isAdmin"
          type="button"
          class="btn btn--ghost btn--sm btn--icon"
          :aria-label="`Borrar ${s.filename}`"
          @click="removeScore(s)"
        >
          <AppIcon name="trash" :size="16" />
        </button>
      </li>
    </ul>
    <p v-else class="muted">Sin partituras para tu instrumento.</p>

    <form v-if="isAdmin" class="card card--soft stack" @submit.prevent="upload">
      <h3>Subir partitura</h3>
      <div class="field">
        <label :for="`${uid}-file`">Archivo PDF</label>
        <input :id="`${uid}-file`" ref="fileInput" type="file" accept="application/pdf" required />
      </div>
      <div class="field">
        <label :for="`${uid}-ins`">Instrumento</label>
        <select :id="`${uid}-ins`" v-model="scoreInstrument">
          <option value="">Clasificar con IA / general</option>
          <option v-for="i in instruments" :key="i.id" :value="i.id">
            {{ instrumentLabel(i.id) }}
          </option>
        </select>
      </div>
      <button class="btn btn--primary" :disabled="busy">
        <AppIcon name="upload" />{{ busy ? 'Subiendo…' : 'Subir PDF' }}
      </button>
      <p v-if="info" class="notice" role="status"><AppIcon name="sparkles" />{{ info }}</p>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
    </form>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{
  groupId: string
  piece: Piece
  isAdmin: boolean
  instruments: Instrument[]
}>()
const { ask } = useUi()
const uid = useId()
const scores = ref<ScoreFile[]>([]),
  loading = ref(true),
  busy = ref(false),
  info = ref(''),
  error = ref(''),
  scoreInstrument = ref('')
const fileInput = ref<HTMLInputElement>()
const base = computed(() => `/api/groups/${props.groupId}/repertoire/${props.piece.id}/scores`)

async function load() {
  scores.value = (await $fetch<Api<ScoreFile[]>>(base.value)).data
  loading.value = false
}
watch(
  () => props.piece.id,
  () => {
    loading.value = true
    info.value = error.value = ''
    load()
  },
  { immediate: true },
)
async function upload() {
  error.value = ''
  const file = fileInput.value?.files?.[0]
  if (!file) return
  const form = new FormData()
  form.append('file', file)
  if (scoreInstrument.value) form.append('instrumentId', scoreInstrument.value)
  else form.append('autoClassify', 'true')
  busy.value = true
  try {
    const r = await $fetch<Api<ScoreUpload>>(base.value, { method: 'POST', body: form })
    info.value = r.data.classification
      ? r.data.instrumentId
        ? `Clasificada como ${instrumentLabel(r.data.instrumentId).toLowerCase()} (${Math.round(r.data.classification.confidence * 100)} %).`
        : 'No se pudo identificar el instrumento: queda como general.'
      : ''
    if (fileInput.value) fileInput.value.value = ''
    await load()
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
async function removeScore(s: ScoreFile) {
  const ok = await ask({
    title: `¿Borrar «${s.filename}»?`,
    message: 'Los músicos dejarán de verla.',
    confirmLabel: 'Borrar',
    danger: true,
  })
  if (!ok) return
  await $fetch(`${base.value}/${s.id}`, { method: 'DELETE' })
  await load()
}
</script>
