<template>
  <div>
    <h1>Mi cuenta</h1>

    <h2>Avisos y calendario</h2>
    <label
      ><input
        type="checkbox"
        :checked="prefs?.notifyEmail"
        @change="setEmail(($event.target as HTMLInputElement).checked)"
      />
      Recibir avisos también por email</label
    >

    <h2>Notificaciones push</h2>
    <p v-if="!pushOk" class="muted">
      Este navegador no admite notificaciones push. En iPhone, instala primero Legato en la pantalla
      de inicio (iOS 16.4+).
    </p>
    <template v-else>
      <label
        ><input
          type="checkbox"
          :checked="prefs?.notifyPush"
          @change="setPushPref(($event.target as HTMLInputElement).checked)"
        />
        Recibir avisos push en mis dispositivos</label
      >
      <div class="row">
        <button
          v-if="!hereOn"
          class="primary"
          :disabled="pushBusy"
          data-testid="push-enable"
          @click="togglePush(true)"
        >
          Activar en este dispositivo
        </button>
        <button v-else :disabled="pushBusy" data-testid="push-disable" @click="togglePush(false)">
          Desactivar en este dispositivo
        </button>
        <button v-if="hereOn" :disabled="pushBusy" @click="testPush">Enviar prueba</button>
        <span class="muted">{{ prefs?.pushDevices || 0 }} dispositivo(s) registrados</span>
      </div>
      <p v-if="pushMsg" :class="pushErr ? 'error' : 'muted'">{{ pushMsg }}</p>
    </template>
    <p>
      <template v-if="prefs?.icalToken"
        >Calendario personal (iCal): <code>{{ icalUrl }}</code></template
      >
      <button style="margin-left: 0.5rem" @click="newIcal">
        {{ prefs?.icalToken ? 'Regenerar enlace' : 'Crear enlace de calendario' }}
      </button>
    </p>

    <h2>Acceso a la API</h2>
    <p class="muted">
      Las claves actúan con tus permisos. Documentación:
      <a href="/api/v1/openapi.json">/api/v1/openapi.json</a> · MCP: <code>POST /mcp</code>
    </p>
    <form class="row" @submit.prevent="create">
      <input v-model="name" placeholder="Nombre de la clave" required />
      <select v-model="scope">
        <option value="read">Solo lectura</option>
        <option value="write">Lectura y escritura</option>
      </select>
      <button class="primary">Crear clave</button>
    </form>
    <p v-if="created" class="card">
      Copia tu clave ahora, no se volverá a mostrar: <code>{{ created }}</code>
    </p>
    <p v-if="error" class="error">{{ error }}</p>
    <ul class="list">
      <li v-for="k in keys" :key="k.id">
        <span class="grow"
          >{{ k.name }} <code>{{ k.prefix }}…</code></span
        >
        <span class="badge">{{ k.scope }}</span>
        <span class="muted">{{ k.lastUsedAt ? 'usada ' + k.lastUsedAt : 'sin usar' }}</span>
        <button class="danger" style="margin: 0" @click="revoke(k)">Revocar</button>
      </li>
    </ul>

    <h2>Aplicaciones conectadas</h2>
    <ul class="list">
      <li v-for="g in grants" :key="g.clientId + g.scope">
        <span class="grow">{{ g.name }}</span>
        <span class="badge">{{
          g.scope.includes('write') ? 'lectura y escritura' : 'solo lectura'
        }}</span>
        <button class="danger" style="margin: 0" @click="revokeGrant(g)">Desconectar</button>
      </li>
      <li v-if="!grants?.length" class="muted">Ninguna aplicación conectada.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>('/api/account/api-keys', { headers })
const { data: prefsData, refresh: refreshPrefs } = await useFetch<any>('/api/account/preferences', {
  headers,
})
const { data: grantsData, refresh: refreshGrants } = await useFetch<any>(
  '/api/account/oauth-grants',
  { headers },
)
const keys = computed(() => data.value?.data as any[])
const prefs = computed(() => prefsData.value?.data)
const grants = computed(() => grantsData.value?.data as any[])
const icalUrl = computed(() =>
  import.meta.client ? `${location.origin}/calendar/${prefs.value?.icalToken}.ics` : '',
)
const name = ref(''),
  scope = ref('read'),
  created = ref(''),
  error = ref('')

async function create() {
  error.value = ''
  try {
    const r = await $fetch<any>('/api/account/api-keys', {
      method: 'POST',
      body: { name: name.value, scope: scope.value },
    })
    created.value = r.data.key
    name.value = ''
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function revoke(k: any) {
  await $fetch(`/api/account/api-keys/${k.id}`, { method: 'DELETE' })
  await refresh()
}
async function revokeGrant(g: any) {
  await $fetch(`/api/account/oauth-grants/${g.clientId}`, { method: 'DELETE' })
  await refreshGrants()
}
async function setEmail(v: boolean) {
  await $fetch('/api/account/preferences', { method: 'PUT', body: { notifyEmail: v } })
  await refreshPrefs()
}
async function setPushPref(v: boolean) {
  await $fetch('/api/account/preferences', { method: 'PUT', body: { notifyPush: v } })
  await refreshPrefs()
}
const pushOk = ref(false),
  hereOn = ref(false),
  pushBusy = ref(false),
  pushMsg = ref(''),
  pushErr = ref(false)
onMounted(async () => {
  pushOk.value = pushSupported()
  if (pushOk.value) hereOn.value = await pushEnabledHere().catch(() => false)
})
async function togglePush(on: boolean) {
  pushBusy.value = true
  pushMsg.value = ''
  pushErr.value = false
  try {
    if (on) {
      await enablePush()
      if (!prefs.value?.notifyPush) await setPushPref(true)
    } else await disablePush()
    hereOn.value = on
    await refreshPrefs()
  } catch (e) {
    pushErr.value = true
    pushMsg.value = errorMessage(e)
  }
  pushBusy.value = false
}
async function testPush() {
  pushMsg.value = ''
  pushErr.value = false
  try {
    const r = await $fetch<any>('/api/push/test', { method: 'POST' })
    pushMsg.value = r.data.delivered
      ? 'Prueba enviada.'
      : 'El servidor no pudo entregar la prueba; revisa los permisos del navegador.'
    pushErr.value = !r.data.delivered
  } catch (e) {
    pushErr.value = true
    pushMsg.value = errorMessage(e)
  }
}
async function newIcal() {
  await $fetch('/api/account/ical-token', { method: 'POST' })
  await refreshPrefs()
}
</script>
