<template>
  <div class="card narrow">
    <h1>Autorizar acceso</h1>
    <p v-if="error" class="error">{{ error }}</p>
    <template v-else-if="client">
      <p>
        <strong>{{ client.name }}</strong> quiere acceder a tu cuenta de Legato con tus permisos.
      </p>
      <label
        >Nivel de acceso
        <select v-model="scope">
          <option value="public-api:read">Solo lectura</option>
          <option value="public-api:read public-api:write">
            Lectura y escritura (puede crear eventos)
          </option>
        </select>
      </label>
      <p class="muted">El acceso caduca a los 30 días sin renovar.</p>
      <div class="row">
        <button class="primary" :disabled="busy" @click="decide(true)">Permitir</button>
        <button :disabled="busy" @click="decide(false)">Cancelar</button>
      </div>
    </template>
  </div>
</template>

<script setup lang="ts">
const q = useRoute().query as Record<string, string>
const headers = useRequestHeaders(['cookie'])
const error = ref(''),
  busy = ref(false)
const scope = ref(
  q.scope?.includes('write') ? 'public-api:read public-api:write' : 'public-api:read',
)
const invalid =
  q.response_type !== 'code' || q.code_challenge_method !== 'S256' || !q.code_challenge
if (invalid) error.value = 'Petición no válida: se requiere response_type=code y PKCE S256.'
const { data: client, error: fetchError } = await useFetch<any>('/api/oauth/client', {
  headers,
  query: { client_id: q.client_id, redirect_uri: q.redirect_uri },
  transform: (r: any) => r.data,
  immediate: !invalid,
})
if (fetchError.value) error.value = 'Cliente o redirect_uri no registrados.'

async function decide(approve: boolean) {
  busy.value = true
  try {
    const r = await $fetch<any>('/api/oauth/consent', {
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
