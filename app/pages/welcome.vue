<template>
  <div class="page">
    <PageHeader
      title="Primeros pasos"
      subtitle="Pon en marcha tu agrupación en cinco pasos. Se marcan solos cuando los completas."
    />

    <EmptyState
      v-if="!adminGroups.length"
      icon="sparkles"
      title="Primero, crea tu agrupación"
      text="Dale nombre a tu banda, coro u orquesta y vuelve aquí para continuar."
    >
      <NuxtLink to="/" class="btn btn--primary">Crear agrupación</NuxtLink>
    </EmptyState>

    <template v-else>
      <div class="card stack">
        <div v-if="adminGroups.length > 1" class="field" style="max-width: 360px">
          <label for="w-group">Agrupación</label>
          <select id="w-group" v-model="selected">
            <option v-for="g in adminGroups" :key="g.id" :value="g.id">{{ g.displayName }}</option>
          </select>
        </div>
        <template v-if="progress">
          <div class="row between">
            <strong>{{ progress.completed }} de {{ progress.total }} pasos completados</strong>
            <span class="muted num">{{ pct }} %</span>
          </div>
          <div
            class="bar"
            role="progressbar"
            :aria-valuenow="pct"
            aria-valuemin="0"
            aria-valuemax="100"
            aria-label="Progreso de la guía"
          >
            <span :style="{ width: pct + '%' }" />
          </div>
          <p v-if="pct === 100" class="notice notice--success">
            <AppIcon name="check" />¡Todo listo! Tu agrupación ya está en marcha.
          </p>
        </template>
      </div>

      <ol v-if="progress" class="steps">
        <li v-for="(s, i) in steps" :key="s.key" :class="['card', 'step', { done: s.done }]">
          <span class="step__num" aria-hidden="true">
            <AppIcon v-if="s.done" name="check" :size="18" :stroke="2.25" />
            <template v-else>{{ i + 1 }}</template>
          </span>
          <div class="grow stack-sm" style="gap: 2px">
            <h2 class="step__title">
              <AppIcon :name="s.icon" :size="18" />{{ s.title }}
              <span v-if="s.done" class="badge badge--success">Hecho</span>
            </h2>
            <p class="muted">{{ s.text }}</p>
          </div>
          <NuxtLink
            :to="link(s.to)"
            :class="['btn', 'btn--sm', !s.done && s.key === nextKey && 'btn--primary']"
            >{{ s.done ? 'Revisar' : s.cta }}</NuxtLink
          >
        </li>
      </ol>

      <div class="card card--soft stack-sm">
        <h2 class="card__title row"><AppIcon name="lightbulb" :size="18" />Consejos</h2>
        <ul class="tips">
          <li>
            Los músicos no instalan nada: entran con su cuenta desde el navegador y la agenda se
            sincroniza (iCal) con su móvil.
          </li>
          <li>Pasa lista con QR o geolocalización en cada ensayo.</li>
          <li>
            Puedes volver a esta guía cuando quieras desde el aviso de tu agrupación o desde el
            menú.
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data: res } = await useFetch<Api<GroupListItem[]>>('/api/groups', { headers })
const adminGroups = computed(() => (res.value?.data ?? []).filter((g) => g.role === 'admin'))
const selected = ref<string>(adminGroups.value[0]?.id ?? '')
const { data: prog } = await useAsyncData(
  'onboarding',
  () =>
    selected.value
      ? $fetch<Api<OnboardingInfo>>(`/api/groups/${selected.value}/onboarding`, { headers })
      : Promise.resolve(null),
  { watch: [selected] },
)
const progress = computed(() => prog.value?.data)
const doneByKey = computed(() =>
  Object.fromEntries((progress.value?.steps ?? []).map((s) => [s.key, s.done])),
)
const steps = computed(() =>
  ONBOARDING_STEPS.map((s) => ({ ...s, done: !!doneByKey.value[s.key] })),
)
// Solo el siguiente paso pendiente se destaca como acción principal
const nextKey = computed(() => steps.value.find((s) => !s.done)?.key)
const pct = computed(() =>
  progress.value ? Math.round((progress.value.completed / progress.value.total) * 100) : 0,
)
const link = (to: string) => `/groups/${selected.value}${to ? '/' + to : ''}`
</script>

<style scoped>
.steps {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}
.step {
  display: flex;
  align-items: center;
  gap: var(--space-4);
  flex-wrap: wrap;
}
.step__num {
  width: 36px;
  height: 36px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: var(--brand-soft);
  color: var(--brand-ink);
  font-weight: 700;
  flex: none;
  font-variant-numeric: tabular-nums;
}
.done .step__num {
  background: var(--success-soft);
  color: var(--success);
}
.step__title {
  font-size: 16px;
  display: flex;
  align-items: center;
  gap: var(--space-2);
  flex-wrap: wrap;
}
.step__title .icon {
  color: var(--ink-muted);
}
.tips {
  margin: 0;
  padding-left: 1.2rem;
  display: grid;
  gap: var(--space-1);
  color: var(--ink-muted);
  font-size: 15px;
}
@media (max-width: 639px) {
  .step > .btn {
    width: 100%;
  }
}
</style>
