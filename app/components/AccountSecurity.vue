<template>
  <section class="settings">
    <div class="settings__intro">
      <h2>Email</h2>
      <p class="muted">Con él entras en Legato y recibes los avisos.</p>
    </div>
    <form class="card stack" @submit.prevent="changeEmail">
      <div class="field">
        <label for="acc-email">Email</label>
        <input id="acc-email" v-model="email.value" type="email" required autocomplete="email" />
      </div>
      <div v-if="email.value && email.value !== user?.email" class="field">
        <label for="acc-email-pw">Contraseña actual</label>
        <input
          id="acc-email-pw"
          v-model="email.password"
          type="password"
          required
          autocomplete="current-password"
        />
      </div>
      <p
        v-if="email.msg"
        :class="['notice', email.err ? 'notice--danger' : 'notice--success']"
        role="status"
      >
        <AppIcon :name="email.err ? 'alert' : 'check'" />{{ email.msg }}
      </p>
      <div class="actions">
        <button class="btn btn--primary" :disabled="email.busy || email.value === user?.email">
          {{ email.busy ? 'Guardando…' : 'Cambiar email' }}
        </button>
      </div>
    </form>
  </section>

  <section class="settings">
    <div class="settings__intro">
      <h2>Contraseña</h2>
      <p class="muted">Al cambiarla se cierra la sesión en el resto de dispositivos.</p>
    </div>
    <form class="card stack" @submit.prevent="changePassword">
      <!-- Campo oculto para que los gestores de contraseñas asocien la nueva a esta cuenta -->
      <input type="email" :value="user?.email" autocomplete="username" hidden />
      <div class="field">
        <label for="acc-pw-current">Contraseña actual</label>
        <input
          id="acc-pw-current"
          v-model="pw.current"
          type="password"
          required
          autocomplete="current-password"
        />
      </div>
      <div class="field">
        <label for="acc-pw-new">Contraseña nueva</label>
        <input
          id="acc-pw-new"
          v-model="pw.next"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
          aria-describedby="acc-pw-hint"
        />
        <span id="acc-pw-hint" class="hint">Mínimo 8 caracteres.</span>
      </div>
      <p
        v-if="pw.msg"
        :class="['notice', pw.err ? 'notice--danger' : 'notice--success']"
        role="status"
      >
        <AppIcon :name="pw.err ? 'alert' : 'check'" />{{ pw.msg }}
      </p>
      <div class="actions">
        <button class="btn btn--primary" :disabled="pw.busy">
          {{ pw.busy ? 'Guardando…' : 'Cambiar contraseña' }}
        </button>
      </div>
    </form>
  </section>

  <section class="settings">
    <div class="settings__intro">
      <h2>Sesiones abiertas</h2>
      <p class="muted">Dispositivos desde los que has entrado. Cierra los que no reconozcas.</p>
    </div>
    <div class="stack">
      <ul class="rows">
        <li v-for="sess in sessions" :key="sess.id">
          <AppIcon name="phone" />
          <span class="grow">
            <span class="title">{{ sess.device }}</span>
            <span class="muted">
              · {{ sess.createdAt ? `desde ${fmtDate(sess.createdAt)}` : 'antes de 2026' }}</span
            >
          </span>
          <span v-if="sess.current" class="badge badge--brand">Esta sesión</span>
          <button
            v-else
            type="button"
            class="btn btn--sm"
            :aria-label="`Cerrar la sesión de ${sess.device}`"
            @click="closeOne(sess)"
          >
            Cerrar
          </button>
        </li>
      </ul>
      <div v-if="others > 0" class="actions">
        <button type="button" class="btn btn--danger" @click="closeOthers">
          Cerrar las otras {{ others }} sesiones
        </button>
      </div>
    </div>
  </section>
</template>

<script setup lang="ts">
interface Session {
  id: string
  current: boolean
  createdAt: string | null
  device: string
}
const { user, refresh: refreshUser } = useAuth()
const { ask, toast } = useUi()
const headers = useRequestHeaders(['cookie'])
const { data: sessData, refresh: refreshSessions } = await useFetch<{ data: Session[] }>(
  '/api/account/sessions',
  { headers },
)
const sessions = computed(() => sessData.value?.data ?? [])
const others = computed(() => sessions.value.filter((s) => !s.current).length)
const fmtDate = (iso: string) =>
  new Date(iso).toLocaleDateString('es-ES', { day: 'numeric', month: 'short', year: 'numeric' })

const email = reactive({
  value: user.value?.email ?? '',
  password: '',
  busy: false,
  msg: '',
  err: false,
})
async function changeEmail() {
  Object.assign(email, { busy: true, msg: '', err: false })
  try {
    const r = await $fetch<{ data: { changed: boolean; pending?: string } }>('/api/account/email', {
      method: 'POST',
      body: { email: email.value, currentPassword: email.password },
    })
    email.password = ''
    if (r.data.changed) {
      await refreshUser()
      email.msg = 'Email cambiado.'
    } else {
      email.msg = `Te hemos enviado un enlace a ${r.data.pending}. El cambio se aplicará al abrirlo (caduca en 24 horas).`
      email.value = user.value?.email ?? ''
    }
  } catch (e) {
    Object.assign(email, { msg: errorMessage(e), err: true })
  } finally {
    email.busy = false
  }
}

const pw = reactive({ current: '', next: '', busy: false, msg: '', err: false })
async function changePassword() {
  Object.assign(pw, { busy: true, msg: '', err: false })
  try {
    const r = await $fetch<{ data: { closedSessions: number } }>('/api/account/password', {
      method: 'POST',
      body: { currentPassword: pw.current, newPassword: pw.next },
    })
    Object.assign(pw, { current: '', next: '' })
    pw.msg = r.data.closedSessions
      ? `Contraseña cambiada. Se han cerrado ${r.data.closedSessions} sesiones en otros dispositivos.`
      : 'Contraseña cambiada.'
    await refreshSessions()
  } catch (e) {
    Object.assign(pw, { msg: errorMessage(e), err: true })
  } finally {
    pw.busy = false
  }
}

async function closeOne(s: Session) {
  try {
    await $fetch(`/api/account/sessions/${s.id}`, { method: 'DELETE' })
    toast(`Sesión de ${s.device} cerrada`)
  } catch (e) {
    toast(errorMessage(e), true)
  }
  await refreshSessions()
}
async function closeOthers() {
  const ok = await ask({
    title: `¿Cerrar las otras ${others.value} sesiones?`,
    message: 'Tendrás que volver a entrar en esos dispositivos. Esta sesión sigue abierta.',
    confirmLabel: 'Cerrar sesiones',
    danger: true,
  })
  if (!ok) return
  await $fetch('/api/account/sessions', { method: 'DELETE' })
  toast('Sesiones cerradas')
  await refreshSessions()
}
</script>
