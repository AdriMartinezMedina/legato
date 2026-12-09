<template>
  <section class="settings">
    <div class="settings__intro">
      <h2>Tus datos</h2>
      <p class="muted">
        Descarga todo lo que Legato guarda de ti o borra tu cuenta. Más detalles en la
        <NuxtLink to="/legal/privacidad">política de privacidad</NuxtLink>.
      </p>
    </div>
    <div class="card stack">
      <form class="stack-sm" @submit.prevent="exportData">
        <h3>Exportar mis datos</h3>
        <p class="muted">
          Un archivo JSON con tu cuenta, agrupaciones, asistencia, pagos, fichas de socio (con el
          IBAN completo), avisos y consentimientos.
        </p>
        <input type="email" :value="user?.email" autocomplete="username" hidden />
        <div class="field">
          <label for="gdpr-export-pw">Contraseña actual</label>
          <input
            id="gdpr-export-pw"
            v-model="exp.password"
            type="password"
            required
            autocomplete="current-password"
          />
        </div>
        <p
          v-if="exp.msg"
          :class="['notice', exp.err ? 'notice--danger' : 'notice--success']"
          role="status"
        >
          <AppIcon :name="exp.err ? 'alert' : 'check'" />{{ exp.msg }}
        </p>
        <div class="actions">
          <button class="btn" :disabled="exp.busy">
            <AppIcon name="download" />{{ exp.busy ? 'Preparando…' : 'Descargar mis datos' }}
          </button>
        </div>
      </form>

      <hr class="sep" />

      <div class="stack-sm">
        <h3>Borrar mi cuenta</h3>
        <p class="muted">
          Se borran tu cuenta y tus datos personales. Tus agrupaciones conservan el historial
          (asistencia, pagos) a nombre de «Exmiembro». Si eres socio de una sociedad, tu ficha es de
          la sociedad: pídele a la junta que la borre si quieres.
        </p>
        <div v-if="!del.open" class="actions">
          <button type="button" class="btn btn--danger" @click="openDelete">
            Borrar mi cuenta…
          </button>
        </div>
        <form v-else class="stack-sm" @submit.prevent="deleteAccount">
          <template v-if="plan?.blockers.length">
            <p class="notice notice--danger" role="alert">
              <AppIcon name="alert" />Antes de borrar tu cuenta resuelve esto:
            </p>
            <ul class="plan">
              <li v-for="b in plan.blockers" :key="b.groupId">
                <NuxtLink :to="`/groups/${b.groupId}/members`">{{ b.name }}</NuxtLink>:
                {{ b.reason }}
              </li>
            </ul>
          </template>
          <template v-else-if="plan">
            <div v-if="plan.groupsToDelete.length" class="notice notice--brass">
              <AppIcon name="alert" />
              <span>
                Eres el único miembro de estas agrupaciones y se borrarán por completo con tu
                cuenta:
                <strong>{{ plan.groupsToDelete.map((g) => g.name).join(', ') }}</strong>.
                <template v-if="plan.groupsToDelete.some((g) => g.hasSociety)">
                  Incluye los socios y cobros de su sociedad: exporta antes lo que necesites.
                </template>
              </span>
            </div>
            <div class="field">
              <label for="gdpr-del-pw">Contraseña actual</label>
              <input
                id="gdpr-del-pw"
                v-model="del.password"
                type="password"
                required
                autocomplete="current-password"
              />
            </div>
            <div class="field">
              <label for="gdpr-del-confirm">Escribe <strong>BORRAR</strong> para confirmar</label>
              <input id="gdpr-del-confirm" v-model="del.confirm" required autocomplete="off" />
            </div>
          </template>
          <p v-if="del.msg" class="notice notice--danger" role="alert">
            <AppIcon name="alert" />{{ del.msg }}
          </p>
          <div class="actions">
            <button type="button" class="btn" @click="del.open = false">Cancelar</button>
            <button
              v-if="plan && !plan.blockers.length"
              class="btn btn--danger"
              :disabled="del.busy || del.confirm !== 'BORRAR'"
            >
              {{ del.busy ? 'Borrando…' : 'Borrar mi cuenta para siempre' }}
            </button>
          </div>
        </form>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
const { user } = useAuth()
const exp = reactive({ password: '', busy: false, msg: '', err: false })
const del = reactive({ open: false, password: '', confirm: '', busy: false, msg: '' })
const plan = ref<{
  blockers: { groupId: string; name: string; reason: string }[]
  groupsToDelete: { groupId: string; name: string; hasSociety: boolean }[]
} | null>(null)

async function exportData() {
  Object.assign(exp, { busy: true, msg: '', err: false })
  try {
    const res = await fetch('/api/account/privacy/export', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password: exp.password }),
    })
    if (!res.ok) {
      const body = await res.json().catch(() => ({}))
      throw new Error(body.statusMessage || body.message || 'No se pudo exportar')
    }
    const name =
      /filename="([^"]+)"/.exec(res.headers.get('content-disposition') ?? '')?.[1] ??
      'legato-mis-datos.json'
    const a = document.createElement('a')
    a.href = URL.createObjectURL(await res.blob())
    a.download = name
    a.click()
    URL.revokeObjectURL(a.href)
    Object.assign(exp, { password: '', msg: 'Descarga iniciada.' })
  } catch (e) {
    Object.assign(exp, { err: true, msg: errorMessage(e) })
  } finally {
    exp.busy = false
  }
}

async function openDelete() {
  Object.assign(del, { open: true, msg: '', password: '', confirm: '' })
  try {
    plan.value = (await $fetch<any>('/api/account/privacy/deletion')).data
  } catch (e) {
    del.msg = errorMessage(e)
  }
}

async function deleteAccount() {
  Object.assign(del, { busy: true, msg: '' })
  try {
    await $fetch('/api/account/privacy/delete', {
      method: 'POST',
      body: { password: del.password, confirm: del.confirm },
    })
    // La sesión ya no existe: se limpia el estado local y la caché del service worker
    if ('serviceWorker' in navigator) navigator.serviceWorker.controller?.postMessage('clear')
    user.value = null
    await navigateTo('/login?deleted=1')
  } catch (e) {
    del.msg = errorMessage(e)
  } finally {
    del.busy = false
  }
}
</script>

<style scoped>
.sep {
  border: 0;
  border-top: 1px solid var(--line);
  margin: var(--space-2) 0;
}
.plan {
  margin: 0;
  padding-left: var(--space-5);
}
</style>
