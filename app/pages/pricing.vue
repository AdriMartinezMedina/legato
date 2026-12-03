<template>
  <div>
    <h1>Precios</h1>
    <p>
      Gratis para siempre hasta {{ p.freeLimit }} miembros, con todas las funciones. Administradores
      y almacenamiento ilimitados.
    </p>
    <label
      >Número de miembros
      <input v-model.number="members" type="number" min="1" max="1000" />
    </label>
    <div class="card">
      <template v-if="q.free"
        ><h2>Gratis</h2>
        <p>Hasta {{ p.freeLimit }} miembros no pagas nada.</p></template
      >
      <template v-else-if="q.custom"
        ><h2>A medida</h2>
        <p>Para más de 300 miembros, contacta con nosotros.</p></template
      >
      <template v-else>
        <h2>Hasta {{ q.tierMax }} miembros</h2>
        <p>
          <strong>{{ eur(q.yearly) }}/año</strong> (≈ {{ eur(q.monthlyEquivalent) }}/mes) — 2 meses
          gratis
        </p>
        <p>o {{ eur(q.monthly) }}/mes. Impuestos aparte. Prueba de {{ p.trialDays }} días.</p>
      </template>
    </div>
    <h3>Tramos</h3>
    <ul class="list">
      <li v-for="t in p.tiers" :key="t.upTo">
        <span class="grow">Hasta {{ t.upTo }} miembros</span>{{ eur(t.yearly) }}/año ·
        {{ eur(t.monthly) }}/mes
      </li>
    </ul>
    <p class="muted">
      Programa de referidos: {{ eur(p.referralCents) }} de descuento para ambas formaciones.
    </p>
  </div>
</template>

<script setup lang="ts">
const members = ref(30)
const { data } = await useFetch<any>('/api/pricing')
const p = computed(() => data.value.data)
const q = computed(() => {
  const n = Math.max(0, Math.floor(Number(members.value) || 0))
  if (n <= p.value.freeLimit) return { free: true }
  const t = p.value.tiers.find((x: any) => n <= x.upTo)
  return t
    ? {
        free: false,
        tierMax: t.upTo,
        yearly: t.yearly,
        monthly: t.monthly,
        monthlyEquivalent: Math.round(t.yearly / 12),
      }
    : { custom: true }
})
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
</script>
