<template>
  <div class="welcome">
    <div class="hero card">
      <h1>¡Bienvenido a Legato! 🎶</h1>
      <p class="muted">
        Pon en marcha tu agrupación en cinco pasos. Los pasos se marcan solos cuando los completas.
      </p>
      <label v-if="adminGroups.length > 1"
        >Agrupación
        <select v-model="selected">
          <option v-for="g in adminGroups" :key="g.id" :value="g.id">{{ g.displayName }}</option>
        </select>
      </label>
    </div>

    <div v-if="!adminGroups.length" class="card">
      <h3>Primero, crea tu agrupación</h3>
      <p class="muted">Dale nombre a tu banda, coro u orquesta y volverás aquí para continuar.</p>
      <NuxtLink to="/" class="button primary">Crear agrupación</NuxtLink>
    </div>

    <template v-else-if="progress">
      <div class="card">
        <div class="row between">
          <strong>{{ progress.completed }} de {{ progress.total }} pasos completados</strong>
          <span class="muted">{{ pct }}%</span>
        </div>
        <div class="bar"><div class="fill" :style="{ width: pct + '%' }" /></div>
        <p v-if="pct === 100" class="ok">¡Todo listo! Tu agrupación ya está en marcha. 🎉</p>
      </div>

      <ol class="steps">
        <li v-for="(s, i) in steps" :key="s.key" :class="['card', { done: s.done }]">
          <span class="num">{{ s.done ? '✓' : i + 1 }}</span>
          <div class="body">
            <h3>{{ s.icon }} {{ s.title }}</h3>
            <p class="muted">{{ s.text }}</p>
          </div>
          <NuxtLink :to="link(s.to)" :class="['button', s.done ? '' : 'primary']">{{
            s.done ? 'Revisar' : s.cta
          }}</NuxtLink>
        </li>
      </ol>

      <div class="card">
        <h3>Consejos</h3>
        <ul>
          <li>
            Los músicos no instalan nada: entran con su cuenta desde el navegador y el calendario se
            sincroniza (iCal) con su móvil.
          </li>
          <li>Pasa lista con QR o geolocalización en cada ensayo.</li>
          <li>
            Puedes volver a esta guía cuando quieras desde el aviso de tu agrupación o en
            <code>/welcome</code>.
          </li>
        </ul>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data: res } = await useFetch<any>('/api/groups', { headers })
const adminGroups = computed(() =>
  ((res.value?.data as any[]) ?? []).filter((g) => g.role === 'admin'),
)
const selected = ref<string>(adminGroups.value[0]?.id ?? '')
const { data: prog } = await useAsyncData(
  'onboarding',
  () =>
    selected.value
      ? $fetch<any>(`/api/groups/${selected.value}/onboarding`, { headers })
      : Promise.resolve(null),
  { watch: [selected] },
)
const progress = computed(() => prog.value?.data)
const doneByKey = computed(() =>
  Object.fromEntries((progress.value?.steps ?? []).map((s: any) => [s.key, s.done])),
)
const steps = computed(() =>
  ONBOARDING_STEPS.map((s) => ({ ...s, done: !!doneByKey.value[s.key] })),
)
const pct = computed(() =>
  progress.value ? Math.round((progress.value.completed / progress.value.total) * 100) : 0,
)
const link = (to: string) => `/groups/${selected.value}${to ? '/' + to : ''}`
</script>

<style scoped>
.steps {
  list-style: none;
  padding: 0;
  display: grid;
  gap: 0.75rem;
}
.steps li.card {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.steps .body {
  flex: 1;
}
.steps .body h3 {
  margin: 0 0 0.25rem;
}
.steps .body p {
  margin: 0;
}
.num {
  width: 2.25rem;
  height: 2.25rem;
  border-radius: 50%;
  display: grid;
  place-items: center;
  background: #e8e8f0;
  font-weight: 700;
  flex: none;
}
.done .num {
  background: #2e9e5b;
  color: #fff;
}
.done {
  opacity: 0.8;
}
.bar {
  height: 0.6rem;
  background: #e8e8f0;
  border-radius: 99px;
  overflow: hidden;
  margin-top: 0.5rem;
}
.fill {
  height: 100%;
  background: linear-gradient(90deg, #6c5ce7, #2e9e5b);
  transition: width 0.4s;
}
.ok {
  color: #2e9e5b;
  font-weight: 600;
  margin-bottom: 0;
}
.button {
  text-decoration: none;
  padding: 0.45rem 0.9rem;
  border-radius: 8px;
  border: 1px solid #ccc;
  white-space: nowrap;
}
</style>
