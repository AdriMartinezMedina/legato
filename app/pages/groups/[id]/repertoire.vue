<template>
  <div class="page">
    <PageHeader
      title="Repertorio"
      :subtitle="`${pieces?.length ?? 0} ${pieces?.length === 1 ? 'obra' : 'obras'} · partituras por instrumento`"
    >
      <template v-if="isAdmin" #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="addOpen = true">
          <AppIcon name="plus" />Añadir obra
        </button>
      </template>
    </PageHeader>

    <div v-if="pieces?.length" :class="['repertoire', open && isDesktop && 'with-panel']">
      <div class="table-wrap">
        <table class="rtable">
          <thead>
            <tr>
              <th>Obra</th>
              <th>Compositor</th>
              <th><span class="sr-only">Partituras</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in pieces" :key="p.id" :class="{ selected: open?.id === p.id }">
              <td class="primary-cell">
                <span class="row" style="flex-wrap: nowrap">
                  <span class="piece-icon"><AppIcon name="music" :size="18" /></span>{{ p.title }}
                </span>
              </td>
              <td data-label="Compositor" class="muted">{{ p.composer || '—' }}</td>
              <td class="actions-cell" data-label="">
                <button
                  type="button"
                  class="btn btn--sm"
                  :aria-expanded="open?.id === p.id"
                  @click="toggle(p)"
                >
                  <AppIcon name="file" :size="16" />Partituras
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>

      <aside v-if="open && isDesktop" class="card panel stack" aria-label="Partituras de la obra">
        <div class="row between" style="flex-wrap: nowrap; align-items: flex-start">
          <div class="stack-sm" style="gap: 0">
            <p class="overline">Partituras</p>
            <h2 class="display panel__title">{{ open.title }}</h2>
            <p v-if="open.composer" class="muted">{{ open.composer }}</p>
          </div>
          <button type="button" class="icon-btn" aria-label="Cerrar" @click="open = null">
            <AppIcon name="x" />
          </button>
        </div>
        <ScoreList :group-id="id" :piece="open" :is-admin="isAdmin" :instruments="instruments" />
      </aside>
    </div>
    <EmptyState
      v-else
      icon="music"
      title="Sin obras todavía"
      :text="
        isAdmin
          ? 'Añade las obras que trabajáis y sube sus partituras: cada músico verá la suya.'
          : 'Cuando la dirección añada obras, aquí encontrarás tus partituras.'
      "
    >
      <button v-if="isAdmin" type="button" class="btn btn--primary" @click="addOpen = true">
        <AppIcon name="plus" />Añadir obra
      </button>
    </EmptyState>

    <button v-if="isAdmin" type="button" class="fab" @click="addOpen = true">
      <AppIcon name="plus" />Añadir obra
    </button>

    <AppDialog
      v-if="!isDesktop"
      :open="!!open"
      :title="open?.title ?? ''"
      :description="open?.composer ?? undefined"
      size="full"
      @update:open="(v) => !v && (open = null)"
    >
      <ScoreList
        v-if="open"
        :group-id="id"
        :piece="open"
        :is-admin="isAdmin"
        :instruments="instruments"
      />
    </AppDialog>

    <AppDialog v-model:open="addOpen" title="Añadir obra" size="narrow" form @submit="add">
      <div class="field">
        <label for="r-title">Título</label>
        <input id="r-title" v-model="title" required />
      </div>
      <div class="field">
        <label for="r-composer">Compositor <span class="muted">(opcional)</span></label>
        <input id="r-composer" v-model="composer" />
      </div>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="addOpen = false">Cancelar</button>
        <button class="btn btn--primary">Añadir</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<Piece[]>>(`/api/groups/${id}/repertoire`, { headers })
const { data: ins } = await useFetch<Api<Instrument[]>>('/api/instruments')
const pieces = computed(() => data.value?.data)
const instruments = computed(() => ins.value?.data ?? [])
const title = ref(''),
  composer = ref(''),
  error = ref(''),
  addOpen = ref(false),
  open = ref<Piece | null>(null)

// En escritorio las partituras se abren en un panel lateral; en tablet y móvil, en una hoja
const isDesktop = useIsDesktop()

async function add() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/repertoire`, {
      method: 'POST',
      body: { title: title.value, composer: composer.value || undefined },
    })
    title.value = composer.value = ''
    addOpen.value = false
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
function toggle(p: Piece) {
  open.value = open.value?.id === p.id ? null : p
}
</script>

<style scoped>
.repertoire {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}
.repertoire.with-panel {
  grid-template-columns: minmax(0, 1fr) 400px;
}
.panel {
  position: sticky;
  top: var(--space-6);
}
.panel__title {
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
}
.piece-icon {
  display: inline-grid;
  place-items: center;
  width: 32px;
  height: 32px;
  border-radius: var(--radius-sm);
  background: var(--brand-soft);
  color: var(--brand-ink);
  flex: none;
}
tr.selected td {
  background: var(--brand-soft);
}
</style>
