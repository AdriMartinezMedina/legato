<template>
  <div v-if="b">
    <h2>Plan y facturación</h2>
    <p v-if="route.query.checkout === 'ok'" class="muted">
      Gracias: en cuanto el pago se confirme, el plan se activará.
    </p>
    <div class="card">
      <p>
        <strong>{{ b.members }}</strong> miembros activos · Plan:
        <span class="badge">{{ label[b.plan] }}</span>
      </p>
      <p v-if="b.plan === 'trial'">La prueba termina el {{ day(b.trialEndsAt) }}.</p>
      <p v-if="b.plan === 'active'">
        Cubre hasta {{ b.tierMax }} miembros<span v-if="b.currentPeriodEnd">
          · renueva el {{ day(b.currentPeriodEnd) }}</span
        >.
      </p>
      <p v-if="!b.covered" class="error">Necesitas un plan de pago para añadir más miembros.</p>
      <div v-if="!b.quote.free && !b.quote.custom" class="row">
        <button class="primary" @click="checkout('year')">Anual {{ eur(b.quote.yearly) }}</button>
        <button @click="checkout('month')">Mensual {{ eur(b.quote.monthly) }}</button>
      </div>
      <button v-if="b.hasCustomer" @click="portal">Gestionar suscripción</button>
      <p v-if="error" class="error">{{ error }}</p>
    </div>
    <div class="card">
      <h3>Referidos</h3>
      <p>
        Tu código: <code>{{ b.referral.code }}</code> · {{ b.referral.invited }} invitadas,
        {{ b.referral.rewarded }} con recompensa.
      </p>
      <p>Crédito disponible: {{ eur(b.referral.creditCents) }}. Se descuenta en tu próximo pago.</p>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const route = useRoute()
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<any>(`/api/groups/${id}/billing`, { headers })
const b = computed(() => data.value?.data)
const error = ref('')
const label: Record<string, string> = {
  free: 'Gratis',
  trial: 'Prueba',
  active: 'Activo',
  past_due: 'Pago pendiente',
  unpaid: 'Sin plan',
}
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
const day = (s: string) =>
  new Date(s.includes('T') ? s : s.replace(' ', 'T') + 'Z').toLocaleDateString('es-ES')
async function go(path: string, body?: any) {
  error.value = ''
  try {
    const r = await $fetch<any>(path, { method: 'POST', body })
    window.location.href = r.data.url
  } catch (e) {
    error.value = errorMessage(e)
  }
}
const checkout = (interval: string) => go(`/api/groups/${id}/billing/checkout`, { interval })
const portal = () => go(`/api/groups/${id}/billing/portal`)
</script>
