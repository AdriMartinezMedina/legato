<template>
  <AuthLayout title="Autorización parental" :subtitle="subtitle">
    <div v-if="state === 'ok'" class="stack">
      <p class="notice notice--success" role="status">
        <AppIcon name="check" />Gracias. {{ name }} ya puede unirse a su agrupación en Legato.
      </p>
    </div>
    <div v-else-if="state === 'error'" class="stack">
      <p class="notice notice--danger" role="alert"><AppIcon name="alert" />{{ error }}</p>
      <p class="muted">Pide a quien se registró que te envíe una nueva solicitud desde Legato.</p>
    </div>
    <div v-else-if="state === 'ready'" class="stack">
      <p>
        <strong>{{ name }}</strong> se ha registrado en Legato, la aplicación de su banda, coro u
        orquesta, y ha indicado que tiene menos de 14 años y que tú eres su madre, padre o tutor
        legal.
      </p>
      <p>
        Si lo autorizas, Legato tratará su nombre, email, asistencia a ensayos y conciertos y los
        avisos que reciba, solo para que su agrupación pueda organizarse. Puedes retirar la
        autorización en cualquier momento pidiendo el borrado de la cuenta.
      </p>
      <p class="muted">
        Antes de decidir, lee la <NuxtLink to="/legal/privacidad">política de privacidad</NuxtLink>.
      </p>
      <button type="button" class="btn btn--primary btn--block" :disabled="busy" @click="grant">
        {{ busy ? 'Un momento…' : 'Soy su madre, padre o tutor y lo autorizo' }}
      </button>
      <p class="hint">Si no conoces esta solicitud, cierra esta página: no se autoriza nada.</p>
    </div>
    <p v-else class="muted" role="status">Comprobando el enlace…</p>
  </AuthLayout>
</template>

<script setup lang="ts">
const token = String(useRoute().query.token ?? '')
const subtitle = 'Para menores de 14 años, según la normativa de protección de datos.'
const state = ref<'checking' | 'ready' | 'ok' | 'error'>('checking'),
  name = ref(''),
  error = ref(''),
  busy = ref(false)

// Abrir el enlace no autoriza nada (los antivirus de correo lo abren): hace falta pulsar el botón
onMounted(async () => {
  if (!token) {
    state.value = 'error'
    error.value = 'El enlace no es válido.'
    return
  }
  try {
    const r = await $fetch<Api<{ name: string }>>('/api/auth/parental-consent', {
      method: 'POST',
      body: { token, preview: true },
    })
    name.value = r.data.name
    state.value = 'ready'
  } catch (e) {
    state.value = 'error'
    error.value = errorMessage(e)
  }
})
async function grant() {
  busy.value = true
  try {
    await $fetch('/api/auth/parental-consent', { method: 'POST', body: { token } })
    state.value = 'ok'
  } catch (e) {
    state.value = 'error'
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
