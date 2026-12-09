<template>
  <AuthLayout title="Darte de baja" :subtitle="subtitle">
    <div v-if="done" class="notice notice--success" role="status">
      <AppIcon name="check" />
      <span v-if="done.kind === 'society'">
        No recibirás más comunicados por email de <strong>{{ done.group }}</strong>. Si cambias de
        idea, pide a la junta que vuelva a darte de alta.
      </span>
      <span v-else-if="done.category">
        Ya no recibirás por email los avisos de <strong>{{ done.category }}</strong>. El resto de
        avisos no cambia y puedes ajustarlos en <NuxtLink to="/account">Mi cuenta</NuxtLink>.
      </span>
      <span v-else>
        Hemos desactivado los avisos por email. Seguirás viéndolos en la app y puedes volver a
        activarlos en <NuxtLink to="/account">Mi cuenta</NuxtLink>.
      </span>
    </div>
    <template v-else-if="token">
      <!-- La baja se confirma con un botón: los antivirus de correo abren los enlaces y no deben darla -->
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <button type="button" class="btn btn--primary btn--block" :disabled="busy" @click="confirm">
        {{ busy ? 'Un momento…' : 'Confirmar la baja' }}
      </button>
    </template>
    <p v-else class="notice notice--danger" role="alert">
      <AppIcon name="alert" />El enlace no es válido. Usa el del último email que recibiste.
    </p>
  </AuthLayout>
</template>

<script setup lang="ts">
const token = String(useRoute().query.t ?? '')
const subtitle = 'Deja de recibir estos emails. Los avisos dentro de la app no cambian.'
const done = ref<{
    kind: 'notification' | 'society'
    group?: string
    category?: string
  } | null>(null),
  error = ref(''),
  busy = ref(false)
async function confirm() {
  busy.value = true
  error.value = ''
  try {
    done.value = (
      await $fetch<{ data: typeof done.value }>('/api/email/unsubscribe', {
        method: 'POST',
        query: { t: token },
      })
    ).data
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
