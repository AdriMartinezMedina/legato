<template>
  <div class="page">
    <PageHeader title="Cuenta" :subtitle="user ? `${user.name} · ${user.email}` : undefined" />

    <section class="settings">
      <div class="settings__intro">
        <h2>Avisos</h2>
        <p class="muted">Cómo te avisamos de eventos, cambios y comunicados.</p>
      </div>
      <div class="card stack">
        <label class="check">
          <input
            type="checkbox"
            :checked="prefs?.notifyEmail"
            @change="setEmail(($event.target as HTMLInputElement).checked)"
          />
          <span>Recibir avisos también por email</span>
        </label>

        <div class="stack-sm">
          <h3>Notificaciones push</h3>
          <p v-if="!pushOk" class="notice">
            <AppIcon name="info" />Este navegador no admite notificaciones push. En iPhone, instala
            primero Legato en la pantalla de inicio (iOS 16.4+).
          </p>
          <template v-else>
            <label class="check">
              <input
                type="checkbox"
                :checked="prefs?.notifyPush"
                @change="setPushPref(($event.target as HTMLInputElement).checked)"
              />
              <span>Recibir avisos push en mis dispositivos</span>
            </label>
            <div class="actions">
              <button
                v-if="!hereOn"
                type="button"
                class="btn btn--primary"
                :disabled="pushBusy"
                data-testid="push-enable"
                @click="togglePush(true)"
              >
                <AppIcon name="bell" />Activar en este dispositivo
              </button>
              <button
                v-else
                type="button"
                class="btn"
                :disabled="pushBusy"
                data-testid="push-disable"
                @click="togglePush(false)"
              >
                Desactivar en este dispositivo
              </button>
              <button
                v-if="hereOn"
                type="button"
                class="btn"
                :disabled="pushBusy"
                @click="testPush"
              >
                <AppIcon name="send" />Enviar prueba
              </button>
            </div>
            <p class="muted">
              <AppIcon name="phone" :size="16" style="vertical-align: -3px" />
              {{ prefs?.pushDevices || 0 }} dispositivo(s) registrados
            </p>
            <p
              v-if="pushMsg"
              :class="['notice', pushErr ? 'notice--danger' : 'notice--success']"
              role="status"
            >
              <AppIcon :name="pushErr ? 'alert' : 'check'" />{{ pushMsg }}
            </p>
          </template>
        </div>
      </div>
    </section>

    <section class="settings">
      <div class="settings__intro">
        <h2>Calendario</h2>
        <p class="muted">
          Suscríbete desde Google Calendar, Outlook o el calendario del móvil para ver tus ensayos y
          actuaciones.
        </p>
      </div>
      <div class="card stack">
        <div v-if="prefs?.icalToken" class="field">
          <span class="label">Enlace iCal personal</span>
          <CopyField :value="icalUrl" />
          <span class="hint">No lo compartas: da acceso a tu agenda.</span>
        </div>
        <div>
          <button type="button" class="btn" @click="newIcal">
            <AppIcon :name="prefs?.icalToken ? 'refresh' : 'calendar'" />{{
              prefs?.icalToken ? 'Regenerar enlace' : 'Crear enlace de calendario'
            }}
          </button>
        </div>
      </div>
    </section>

    <section class="settings">
      <div class="settings__intro">
        <h2>Acceso a la API</h2>
        <p class="muted">
          Las claves actúan con tus permisos. Documentación:
          <a href="/api/v1/openapi.json">OpenAPI</a> · MCP: <code>POST /mcp</code>
        </p>
      </div>
      <div class="stack">
        <form class="card inline-form" @submit.prevent="create">
          <div class="field">
            <label for="k-name">Nombre de la clave</label>
            <input id="k-name" v-model="name" required placeholder="p. ej. Hoja de cálculo" />
          </div>
          <div class="field">
            <label for="k-scope">Permisos</label>
            <select id="k-scope" v-model="scope">
              <option value="read">Solo lectura</option>
              <option value="write">Lectura y escritura</option>
            </select>
          </div>
          <button class="btn btn--primary"><AppIcon name="key" />Crear clave</button>
        </form>
        <div v-if="created" class="notice notice--brass stack-sm" style="display: grid">
          <strong>Copia tu clave ahora: no se volverá a mostrar.</strong>
          <CopyField :value="created" />
        </div>
        <p v-if="error" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ error }}
        </p>
        <div v-if="keys?.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Clave</th>
                <th>Permisos</th>
                <th>Último uso</th>
                <th><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="k in keys" :key="k.id">
                <td class="primary-cell">
                  {{ k.name }} <code>{{ k.prefix }}…</code>
                </td>
                <td data-label="Permisos">
                  <span :class="['badge', k.scope === 'write' && 'badge--brand']">{{
                    k.scope === 'write' ? 'Lectura y escritura' : 'Solo lectura'
                  }}</span>
                </td>
                <td data-label="Último uso" class="muted">
                  {{ k.lastUsedAt ? fmtDay(k.lastUsedAt) : 'Sin usar' }}
                </td>
                <td class="actions-cell" data-label="">
                  <button type="button" class="btn btn--danger btn--sm" @click="revoke(k)">
                    Revocar
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="muted">Todavía no has creado ninguna clave.</p>
      </div>
    </section>

    <section class="settings">
      <div class="settings__intro">
        <h2>Aplicaciones conectadas</h2>
        <p class="muted">
          Asistentes y aplicaciones que autorizaste con OAuth (por ejemplo, vía MCP).
        </p>
      </div>
      <ul v-if="grants?.length" class="rows">
        <li v-for="g in grants" :key="g.clientId + g.scope">
          <AppIcon name="link" />
          <span class="grow title">{{ g.name }}</span>
          <span class="badge">{{
            g.scope.includes('write') ? 'Lectura y escritura' : 'Solo lectura'
          }}</span>
          <button type="button" class="btn btn--danger btn--sm" @click="revokeGrant(g)">
            Desconectar
          </button>
        </li>
      </ul>
      <p v-else class="muted card card--soft">Ninguna aplicación conectada.</p>
    </section>

    <section class="settings hide-desktop">
      <div class="settings__intro">
        <h2>Sesión</h2>
      </div>
      <div>
        <button type="button" class="btn btn--danger btn--block" @click="logout">
          <AppIcon name="logout" />Salir
        </button>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
const { user, logout } = useAuth()
const { ask } = useUi()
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
const origin = ref('')
onMounted(() => (origin.value = location.origin))
const icalUrl = computed(() => `${origin.value}/calendar/${prefs.value?.icalToken}.ics`)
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
  const ok = await ask({
    title: `¿Revocar la clave «${k.name}»?`,
    message: 'Las aplicaciones que la usen dejarán de tener acceso de inmediato.',
    confirmLabel: 'Revocar',
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/account/api-keys/${k.id}`, { method: 'DELETE' })
  await refresh()
}
async function revokeGrant(g: any) {
  const ok = await ask({
    title: `¿Desconectar «${g.name}»?`,
    message: 'Tendrá que volver a pedir permiso para acceder a tu cuenta.',
    confirmLabel: 'Desconectar',
    danger: true,
  })
  if (!ok) return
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

<style scoped>
.settings {
  display: grid;
  gap: var(--space-3) var(--space-8);
  padding-top: var(--space-5);
  border-top: 1px solid var(--line);
}
.settings__intro {
  display: grid;
  gap: var(--space-1);
  align-content: start;
}
.settings__intro h2 {
  font-size: 18px;
}
@media (min-width: 900px) {
  .settings {
    grid-template-columns: 280px minmax(0, 1fr);
  }
}
</style>
