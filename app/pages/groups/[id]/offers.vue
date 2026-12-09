<template>
  <div class="page">
    <PageHeader
      title="Vacantes"
      subtitle="Publica plazas en la bolsa de músicos y revisa los candidatos."
    >
      <template #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="formOpen = true">
          <AppIcon name="plus" />Publicar vacante
        </button>
      </template>
    </PageHeader>

    <div v-if="offers?.length" :class="['vacancies', isDesktop && 'master-detail']">
      <ul class="list">
        <li v-for="o in offers" :key="o.id">
          <button
            type="button"
            :class="['card', 'vacancy', open?.id === o.id && 'on']"
            :aria-expanded="open?.id === o.id"
            @click="toggle(o)"
          >
            <span class="grow stack-sm" style="gap: 4px">
              <span class="title">{{ o.title }}</span>
              <span class="row">
                <span class="badge badge--brand">{{
                  o.instrumentId ? instrumentLabel(o.instrumentId) : 'Cualquier instrumento'
                }}</span>
                <span class="muted"
                  >{{ o.applications }}
                  {{ o.applications === 1 ? 'candidatura' : 'candidaturas' }}</span
                >
              </span>
            </span>
            <AppIcon
              :name="
                isDesktop ? 'chevron_right' : open?.id === o.id ? 'chevron_down' : 'chevron_right'
              "
            />
          </button>
          <div v-if="!isDesktop && open?.id === o.id" class="apps-inline">
            <OfferApplications
              :apps="apps"
              :loading="loadingApps"
              @mark="(a, s) => mark(o, a, s)"
            />
          </div>
        </li>
      </ul>
      <aside v-if="isDesktop" class="card stack detail" aria-live="polite">
        <template v-if="open">
          <div class="stack-sm" style="gap: 2px">
            <p class="overline">Candidatos</p>
            <h2 class="display detail__title">{{ open.title }}</h2>
          </div>
          <OfferApplications
            :apps="apps"
            :loading="loadingApps"
            @mark="(a, s) => open && mark(open, a, s)"
          />
        </template>
        <p v-else class="muted">Elige una vacante para ver sus candidatos.</p>
      </aside>
    </div>
    <EmptyState
      v-else
      icon="search_user"
      title="No hay vacantes publicadas"
      text="Publica una vacante y aparecerá en la bolsa de músicos de Legato."
    >
      <button type="button" class="btn btn--primary" @click="formOpen = true">
        Publicar vacante
      </button>
    </EmptyState>

    <button type="button" class="fab" @click="formOpen = true">
      <AppIcon name="plus" />Publicar vacante
    </button>

    <AppDialog v-model:open="formOpen" title="Publicar vacante" form @submit="create">
      <div class="field">
        <label for="of-title">Título</label>
        <input id="of-title" v-model="form.title" required placeholder="Buscamos trompa" />
      </div>
      <div class="field">
        <label for="of-ins">Instrumento</label>
        <select id="of-ins" v-model="form.instrumentId">
          <option value="">Cualquier instrumento</option>
          <option v-for="i in instruments" :key="i.id" :value="i.id">
            {{ instrumentLabel(i.id) }}
          </option>
        </select>
      </div>
      <div class="field">
        <label for="of-desc">Descripción <span class="muted">(opcional)</span></label>
        <textarea id="of-desc" v-model="form.description" rows="3" />
      </div>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="formOpen = false">Cancelar</button>
        <button class="btn btn--primary">Publicar</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isDesktop = useIsDesktop()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<GroupOffer[]>>(`/api/groups/${id}/offers`, { headers })
const { data: ins } = await useFetch<Api<Instrument[]>>('/api/instruments')
const offers = computed(() => data.value?.data)
const instruments = computed(() => ins.value?.data)
const form = reactive({ title: '', instrumentId: '', description: '' })
const error = ref(''),
  open = ref<GroupOffer | null>(null),
  apps = ref<OfferApplication[]>([]),
  loadingApps = ref(false),
  formOpen = ref(false)

async function create() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/offers`, {
      method: 'POST',
      body: {
        title: form.title,
        instrumentId: form.instrumentId || undefined,
        description: form.description || undefined,
      },
    })
    form.title = form.description = ''
    formOpen.value = false
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function load(o: GroupOffer) {
  apps.value = (
    await $fetch<Api<OfferApplication[]>>(`/api/groups/${id}/offers/${o.id}/applications`)
  ).data
}
async function toggle(o: GroupOffer) {
  open.value = open.value?.id === o.id && !isDesktop.value ? null : o
  if (open.value) {
    loadingApps.value = true
    await load(o)
    loadingApps.value = false
  }
}
async function mark(o: GroupOffer, a: OfferApplication, status: string) {
  await $fetch(`/api/groups/${id}/offers/${o.id}/applications/${a.id}`, {
    method: 'PATCH',
    body: { status },
  })
  await load(o)
}
</script>

<style scoped>
.vacancies.master-detail {
  display: grid;
  grid-template-columns: minmax(0, 2fr) minmax(0, 3fr);
  gap: var(--space-5);
  align-items: start;
}
.vacancy {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  width: 100%;
  text-align: left;
  font: inherit;
  color: inherit;
  cursor: pointer;
}
.vacancy:hover {
  border-color: var(--line-control);
}
.vacancy.on {
  border-color: var(--brand);
  box-shadow: inset 0 0 0 1px var(--brand);
}
.vacancy .title {
  font-weight: 650;
}
.apps-inline {
  padding: var(--space-3) 0 var(--space-2);
}
.detail {
  position: sticky;
  top: var(--space-6);
}
.detail__title {
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
}
</style>
