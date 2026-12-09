<template>
  <div class="consent">
    <div class="card stack">
      <span class="empty__icon"><AppIcon name="shield" :size="24" /></span>
      <h1>Autorizar acceso</h1>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template v-else-if="client">
        <p>
          <strong>{{ client.name }}</strong> quiere acceder a tu cuenta de Legato con tus permisos.
        </p>
        <fieldset class="scopes">
          <legend class="overline">Nivel de acceso</legend>
          <label :class="['radio-card', scope === READ && 'on']">
            <input v-model="scope" type="radio" name="scope" :value="READ" />
            <span class="grow stack-sm" style="gap: 0">
              <strong>Solo lectura</strong>
              <span class="muted">Consulta agrupaciones, eventos y repertorio.</span>
            </span>
          </label>
          <label :class="['radio-card', scope === WRITE && 'on']">
            <input v-model="scope" type="radio" name="scope" :value="WRITE" />
            <span class="grow stack-sm" style="gap: 0">
              <strong>Lectura y escritura</strong>
              <span class="muted">Además, puede crear eventos.</span>
            </span>
          </label>
        </fieldset>
        <p class="muted row">
          <AppIcon name="clock" :size="16" />El acceso caduca a los 30 días sin renovar.
        </p>
        <div class="actions consent__actions">
          <button type="button" class="btn" :disabled="busy" @click="decide(false)">
            Cancelar
          </button>
          <button type="button" class="btn btn--primary" :disabled="busy" @click="decide(true)">
            Permitir
          </button>
        </div>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
const READ = 'public-api:read'
const WRITE = 'public-api:read public-api:write'
const q = useRoute().query as Record<string, string>
const headers = useRequestHeaders(['cookie'])
const error = ref(''),
  busy = ref(false)
const scope = ref(q.scope?.includes('write') ? WRITE : READ)
const invalid =
  q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !q.code_challenge
if (invalid) error.value = 'Petición no válida: se requiere response_type=code y PKCE S256.'
const { data: client, error: fetchError } = await useFetch('/api/oauth/client', {
  headers,
  query: { client_id: q.client_id, redirect_uri: q.redirect_uri },
  transform: (r: Api<{ name: string }>) => r.data,
  immediate: !invalid,
})
if (fetchError.value) error.value = 'Cliente o redirect_uri no registrados.'

async function decide(approve: boolean) {
  busy.value = true
  try {
    const r = await $fetch<{ redirect: string }>('/api/oauth/consent', {
      method: 'POST',
      body: {
        client_id: q.client_id,
        redirect_uri: q.redirect_uri,
        code_challenge: q.code_challenge,
        scope: scope.value,
        state: q.state,
        approve,
      },
    })
    await navigateTo(r.redirect, { external: true })
  } catch (e) {
    error.value = errorMessage(e)
    busy.value = false
  }
}
</script>

<style scoped>
.consent {
  max-width: 480px;
  margin: var(--space-6) auto 0;
}
.scopes {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-2);
}
.scopes legend {
  margin-bottom: var(--space-2);
}
.consent__actions {
  justify-content: flex-end;
}
@media (max-width: 639px) {
  .consent__actions .btn {
    flex: 1;
  }
}
</style>
