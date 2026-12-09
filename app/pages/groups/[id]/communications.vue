<template>
  <div class="page">
    <PageHeader title="Comunicación" subtitle="Anuncios y encuestas para toda la agrupación.">
      <template v-if="isAdmin" #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="show = true">
          <AppIcon name="plus" />Nuevo comunicado
        </button>
      </template>
    </PageHeader>

    <div v-if="items?.length" class="feed">
      <article v-for="c in items" :key="c.id" class="card stack">
        <header class="stack-sm" style="gap: 4px">
          <div class="row">
            <span v-if="c.format === 'survey'" :class="['badge', c.closed ? '' : 'badge--brand']">
              <AppIcon name="chart" :size="14" />{{ c.closed ? 'Encuesta cerrada' : 'Encuesta' }}
            </span>
            <span v-else class="badge badge--brass"
              ><AppIcon name="megaphone" :size="14" />Anuncio</span
            >
            <time class="muted" :datetime="c.createdAt">{{ fmtDay(c.createdAt) }}</time>
          </div>
          <h2 class="card__title" style="font-size: 18px">{{ c.title }}</h2>
        </header>
        <p v-if="c.body" class="pre">{{ c.body }}</p>
        <div
          v-if="c.format === 'survey'"
          class="poll"
          role="group"
          :aria-label="`Opciones de ${c.title}`"
        >
          <button
            v-for="(o, i) in c.options"
            :key="i"
            type="button"
            class="poll__opt"
            :aria-pressed="c.myVote === i"
            :disabled="c.closed"
            @click="vote(c, Number(i))"
          >
            <span
              class="poll__bar"
              :style="{ width: share(c, Number(i)) + '%' }"
              aria-hidden="true"
            />
            <span class="poll__check" aria-hidden="true"
              ><AppIcon v-if="c.myVote === i" name="check" :size="14" :stroke="2.5"
            /></span>
            <span class="grow poll__text">{{ o }}</span>
            <span class="poll__count"
              >{{ c.counts?.[i] ?? 0 }} {{ c.counts?.[i] === 1 ? 'voto' : 'votos' }}</span
            >
          </button>
          <p class="muted">{{ votes(c) }} {{ votes(c) === 1 ? 'voto' : 'votos' }} en total</p>
        </div>
      </article>
    </div>
    <EmptyState
      v-else
      icon="megaphone"
      title="Sin comunicaciones"
      :text="
        isAdmin
          ? 'Publica un anuncio o lanza una encuesta para decidir fechas o repertorio.'
          : 'Aquí verás los anuncios y encuestas de la dirección.'
      "
    >
      <button v-if="isAdmin" type="button" class="btn btn--primary" @click="show = true">
        Nuevo comunicado
      </button>
    </EmptyState>

    <button v-if="isAdmin" type="button" class="fab" @click="show = true">
      <AppIcon name="plus" />Nuevo
    </button>

    <AppDialog v-model:open="show" title="Nuevo comunicado" form @submit="create">
      <div class="seg seg--block" role="group" aria-label="Tipo">
        <button type="button" :aria-pressed="form.format === 'post'" @click="form.format = 'post'">
          <AppIcon name="megaphone" :size="16" />Anuncio
        </button>
        <button
          type="button"
          :aria-pressed="form.format === 'survey'"
          @click="form.format = 'survey'"
        >
          <AppIcon name="chart" :size="16" />Encuesta
        </button>
      </div>
      <div class="field">
        <label for="c-title">Título</label>
        <input id="c-title" v-model="form.title" required />
      </div>
      <div class="field">
        <label for="c-body">Texto <span class="muted">(opcional)</span></label>
        <textarea id="c-body" v-model="form.body" rows="3" />
      </div>
      <template v-if="form.format === 'survey'">
        <div class="field">
          <label for="c-options">Opciones</label>
          <textarea
            id="c-options"
            v-model="optionsText"
            rows="3"
            aria-describedby="c-options-hint"
          />
          <span id="c-options-hint" class="hint">Una por línea, mínimo 2.</span>
        </div>
        <label class="check"><input v-model="form.anonymous" type="checkbox" /> Anónima</label>
      </template>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="show = false">Cancelar</button>
        <button class="btn btn--primary">Publicar</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const { toast } = useUi()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<Communication[]>>(`/api/groups/${id}/communications`, {
  headers,
})
const items = computed(() => data.value?.data ?? [])
const show = ref(false),
  error = ref('')
const form = reactive({ format: 'post', title: '', body: '', anonymous: false })
const optionsText = ref('')
const votes = (c: Communication) => (c.counts ?? []).reduce((a, b) => a + b, 0)
const share = (c: Communication, i: number) =>
  votes(c) ? ((c.counts?.[i] ?? 0) / votes(c)) * 100 : 0

async function create() {
  error.value = ''
  const body: {
    format: string
    title: string
    body?: string
    anonymous: boolean
    options?: string[]
  } = {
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
async function vote(c: Communication, optionIdx: number) {
  try {
    await $fetch(`/api/groups/${id}/communications/${c.id}/vote`, {
      method: 'PUT',
      body: { optionIdx },
    })
    await refresh()
  } catch (e) {
    toast(errorMessage(e), true)
  }
}
</script>

<style scoped>
.feed {
  display: grid;
  gap: var(--space-4);
  max-width: 760px;
}
.poll {
  display: grid;
  gap: var(--space-2);
}
.poll__opt {
  position: relative;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-height: 48px;
  padding: 0 var(--space-4);
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
  overflow: hidden;
}
.poll__opt:disabled {
  cursor: default;
}
.poll__opt[aria-pressed='true'] {
  border-color: var(--brand);
  box-shadow: inset 0 0 0 1px var(--brand);
}
.poll__bar {
  position: absolute;
  inset: 0 auto 0 0;
  background: var(--brand-soft);
  transition: width 0.3s;
}
.poll__check,
.poll__text,
.poll__count {
  position: relative;
}
.poll__check {
  display: grid;
  place-items: center;
  width: 20px;
  height: 20px;
  border-radius: 50%;
  border: 1.5px solid var(--line-control);
  flex: none;
}
.poll__opt[aria-pressed='true'] .poll__check {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--on-brand);
}
.poll__count {
  font-size: 14px;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
  white-space: nowrap;
}
</style>
