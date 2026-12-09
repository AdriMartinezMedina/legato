<template>
  <div v-if="group" class="page">
    <section v-if="isAgenda" class="group-head hide-mobile">
      <div class="grow">
        <h2 class="display group-head__name">{{ group.displayName }}</h2>
        <p class="muted">{{ [group.musicStyle, group.locality].filter(Boolean).join(' · ') }}</p>
      </div>
      <div v-if="group.inviteCode" class="group-head__code">
        <span class="overline">Código de invitación</span>
        <CopyField :value="group.inviteCode" />
      </div>
    </section>

    <div v-if="isAgenda && showGuide && progress" class="guide-banner card">
      <div class="grow stack-sm">
        <div class="row between">
          <strong>Primeros pasos: {{ progress.completed }} de {{ progress.total }}</strong>
          <span class="muted">{{ remainingText }}</span>
        </div>
        <div class="guide-steps" aria-hidden="true">
          <span v-for="n in progress.total" :key="n" :class="{ on: n <= progress.completed }" />
        </div>
      </div>
      <div class="actions">
        <NuxtLink to="/welcome" class="btn btn--primary btn--sm">Ver guía</NuxtLink>
        <button type="button" class="btn btn--ghost btn--sm" @click="dismiss">Ocultar</button>
      </div>
    </div>

    <NuxtPage :group="group" />
  </div>
  <EmptyState
    v-else
    icon="alert"
    title="No se encontró la agrupación"
    text="Puede que ya no formes parte de ella o que el enlace no sea correcto."
  >
    <NuxtLink to="/" class="btn btn--primary">Ir a mis agrupaciones</NuxtLink>
  </EmptyState>
</template>

<script setup lang="ts">
const route = useRoute()
const id = route.params.id as string
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<Api<GroupDetail>>(`/api/groups/${id}`, { headers })
const group = computed(() => data.value?.data)
const current = useCurrentGroup()
watchEffect(() => (current.value = group.value ?? null))
const isAdmin = computed(() => group.value?.membership.role === 'admin')
provide('isAdmin', isAdmin)
const isAgenda = computed(() => route.path === `/groups/${id}`)

const progress = ref<OnboardingInfo | null>(null)
const dismissed = ref(true)
onMounted(async () => {
  dismissed.value = localStorage.getItem(`legato-guide-${id}`) === '1'
  if (!isAdmin.value || dismissed.value) return
  try {
    progress.value = (await $fetch<Api<OnboardingInfo>>(`/api/groups/${id}/onboarding`)).data
  } catch {
    /* sin guía */
  }
})
const showGuide = computed(
  () => !dismissed.value && progress.value && progress.value.completed < progress.value.total,
)
const remainingText = computed(() => {
  const n = progress.value ? progress.value.total - progress.value.completed : 0
  return n === 1
    ? 'Te falta 1 paso para dejarlo todo listo'
    : `Te faltan ${n} pasos para dejarlo todo listo`
})
function dismiss() {
  localStorage.setItem(`legato-guide-${id}`, '1')
  dismissed.value = true
}
</script>

<style scoped>
.group-head {
  display: flex;
  gap: var(--space-4);
  align-items: flex-end;
  flex-wrap: wrap;
  padding-bottom: var(--space-4);
  border-bottom: 1px solid var(--line);
}
.group-head__name {
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
}
.group-head__code {
  display: grid;
  gap: 4px;
  min-width: 0;
}
.guide-banner {
  display: flex;
  gap: var(--space-4);
  align-items: center;
  flex-wrap: wrap;
  background: var(--brand-soft);
  border-color: transparent;
  box-shadow: none;
}
.guide-steps {
  display: grid;
  grid-auto-flow: column;
  gap: 4px;
}
.guide-steps span {
  height: 6px;
  border-radius: var(--radius-pill);
  background: var(--surface);
}
.guide-steps span.on {
  background: var(--brand);
}
</style>
