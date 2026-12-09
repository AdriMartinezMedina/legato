<template>
  <div class="page">
    <PageHeader
      title="Registro de actividad"
      subtitle="Quién cambió qué y cuándo en pagos, sociedad, permisos y borrados. Solo lo ven los propietarios."
    >
      <template #actions>
        <a class="btn" :href="csvUrl" download> <AppIcon name="download" />Exportar CSV </a>
      </template>
    </PageHeader>

    <form class="filters form-grid" @submit.prevent>
      <div class="field">
        <label for="au-area">Área</label>
        <select id="au-area" v-model="filters.area">
          <option value="">Todas</option>
          <option v-for="(label, key) in AREAS" :key="key" :value="key">{{ label }}</option>
        </select>
      </div>
      <div class="field">
        <label for="au-actor">Persona</label>
        <select id="au-actor" v-model="filters.actor">
          <option value="">Todas</option>
          <option v-for="a in actors" :key="a.id" :value="a.id">{{ a.name }}</option>
        </select>
      </div>
      <div class="field">
        <label for="au-from">Desde</label>
        <input id="au-from" v-model="filters.from" type="date" />
      </div>
      <div class="field">
        <label for="au-to">Hasta</label>
        <input id="au-to" v-model="filters.to" type="date" />
      </div>
    </form>

    <p v-if="error" class="notice notice--danger" role="alert">
      <AppIcon name="alert" />{{ error }}
    </p>

    <div v-if="entries.length" class="table-wrap">
      <table class="rtable">
        <thead>
          <tr>
            <th>Fecha</th>
            <th>Área</th>
            <th>Cambio</th>
            <th>Persona</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="e in entries" :key="e.id">
            <td data-label="Fecha" class="nowrap">{{ fmtDateTime(e.createdAt) }}</td>
            <td data-label="Área">
              <span class="badge">{{ AREAS[e.area as keyof typeof AREAS] ?? e.area }}</span>
            </td>
            <td class="primary-cell">
              {{ e.summary }}
              <details v-if="e.before || e.after" class="diff">
                <summary>Detalle</summary>
                <dl>
                  <template v-for="k in diffKeys(e)" :key="k">
                    <dt>{{ k }}</dt>
                    <dd>
                      <span v-if="e.before && k in e.before" class="old">{{
                        show(e.before[k])
                      }}</span>
                      <template v-if="e.before && k in e.before && e.after && k in e.after">
                        →
                      </template>
                      <span v-if="e.after && k in e.after">{{ show(e.after[k]) }}</span>
                    </dd>
                  </template>
                </dl>
              </details>
            </td>
            <td data-label="Persona">
              {{ e.actorName || 'Sistema' }}
              <span v-if="e.via === 'api'" class="muted">(API)</span>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <EmptyState
      v-else-if="!loading"
      icon="clock"
      title="Sin actividad"
      text="Aquí aparecerán los cambios en pagos, sociedad, permisos y los borrados."
    />

    <div v-if="nextCursor" class="row" style="justify-content: center">
      <button type="button" class="btn" :disabled="loading" @click="load(true)">Ver más</button>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const headers = useRequestHeaders(['cookie'])
const AREAS = {
  payments: 'Pagos',
  society: 'Sociedad',
  members: 'Permisos',
  deletions: 'Borrados',
} as const

const filters = reactive({ area: '', actor: '', from: '', to: '' })
const entries = ref<AuditEntryView[]>([])
const actors = ref<{ id: string; name: string }[]>([])
const nextCursor = ref<string | null>(null)
const loading = ref(false)
const error = ref('')

const query = computed(() => Object.fromEntries(Object.entries(filters).filter(([, v]) => v)))
const csvUrl = computed(
  () =>
    `/api/groups/${id}/audit?` + new URLSearchParams({ ...query.value, format: 'csv' }).toString(),
)

async function load(more = false) {
  loading.value = true
  error.value = ''
  try {
    const r = await $fetch<
      Api<AuditEntryView[], { actors: { id: string; name: string }[]; nextCursor: string | null }>
    >(`/api/groups/${id}/audit`, {
      headers,
      query: { ...query.value, cursor: more ? nextCursor.value : undefined },
    })
    entries.value = more ? [...entries.value, ...r.data] : r.data
    actors.value = r.actors
    nextCursor.value = r.nextCursor
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    loading.value = false
  }
}
await load()
watch(filters, () => load())

const diffKeys = (e: AuditEntryView) => [
  ...new Set([...Object.keys(e.before ?? {}), ...Object.keys(e.after ?? {})]),
]
const show = (v: unknown) =>
  v == null || v === '' ? '—' : typeof v === 'object' ? JSON.stringify(v) : String(v)
</script>

<style scoped>
.filters {
  margin-bottom: var(--space-5);
}
.nowrap {
  white-space: nowrap;
}
.diff {
  margin-top: var(--space-2);
  font-size: 0.875rem;
}
.diff summary {
  cursor: pointer;
  color: var(--muted);
}
.diff dl {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-3);
  margin: var(--space-2) 0 0;
}
.diff dt {
  font-family: ui-monospace, monospace;
}
.diff dd {
  margin: 0;
  overflow-wrap: anywhere;
}
.diff .old {
  text-decoration: line-through;
  opacity: 0.7;
}
</style>
