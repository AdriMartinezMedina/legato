<template>
  <div class="page">
    <PageHeader
      title="Precios"
      :subtitle="`Gratis para siempre hasta ${p.freeLimit} miembros, con todas las funciones. Administradores y almacenamiento ilimitados.`"
    />

    <div class="pricing">
      <section class="card stack">
        <div class="field">
          <label for="pr-members">¿Cuántos miembros tiene tu agrupación?</label>
          <div class="stepper">
            <button
              type="button"
              class="btn btn--icon"
              aria-label="Uno menos"
              @click="members = Math.max(1, (Number(members) || 1) - 1)"
            >
              <AppIcon name="minus" />
            </button>
            <input
              id="pr-members"
              v-model.number="members"
              class="input num"
              type="number"
              min="1"
              max="1000"
              inputmode="numeric"
            />
            <button
              type="button"
              class="btn btn--icon"
              aria-label="Uno más"
              @click="members = Math.min(1000, (Number(members) || 0) + 1)"
            >
              <AppIcon name="plus" />
            </button>
          </div>
        </div>

        <div class="price" aria-live="polite">
          <template v-if="q.free">
            <p class="overline">Tu precio</p>
            <p class="price__value">Gratis</p>
            <p class="muted">Hasta {{ p.freeLimit }} miembros no pagas nada.</p>
          </template>
          <template v-else-if="q.custom">
            <p class="overline">Más de 300 miembros</p>
            <p class="price__value">A medida</p>
            <p class="muted">Escríbenos y preparamos un plan para tu agrupación.</p>
          </template>
          <template v-else>
            <p class="overline">Hasta {{ q.tierMax }} miembros</p>
            <p class="price__value">
              {{ eur(q.yearly ?? 0) }}<span class="price__unit">/año</span>
            </p>
            <p class="muted">
              ≈ {{ eur(q.monthlyEquivalent ?? 0) }}/mes · 2 meses gratis frente al pago mensual
            </p>
            <p class="muted">
              O {{ eur(q.monthly ?? 0) }}/mes. Impuestos aparte. Prueba de {{ p.trialDays }} días.
            </p>
          </template>
        </div>
        <NuxtLink v-if="!user" to="/register" class="btn btn--primary btn--block"
          >Empezar gratis</NuxtLink
        >
      </section>

      <section class="stack">
        <h2 class="section-title">Tramos</h2>
        <div class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Miembros</th>
                <th class="n">Anual</th>
                <th class="n">Mensual</th>
              </tr>
            </thead>
            <tbody>
              <tr :class="{ current: q.free }">
                <td class="primary-cell">Hasta {{ p.freeLimit }}</td>
                <td class="n" data-label="Anual">Gratis</td>
                <td class="n" data-label="Mensual">Gratis</td>
              </tr>
              <tr v-for="t in p.tiers" :key="t.upTo" :class="{ current: q.tierMax === t.upTo }">
                <td class="primary-cell">
                  Hasta {{ t.upTo }}
                  <span v-if="q.tierMax === t.upTo" class="badge badge--brand">Tu tramo</span>
                </td>
                <td class="n" data-label="Anual">{{ eur(t.yearly) }}</td>
                <td class="n" data-label="Mensual">{{ eur(t.monthly) }}</td>
              </tr>
            </tbody>
          </table>
        </div>
        <div class="notice notice--brass">
          <AppIcon name="gift" />
          <span
            >Programa de referidos: {{ eur(p.referralCents) }} de descuento para las dos
            agrupaciones cuando una invita a la otra.</span
          >
        </div>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
const { user } = useAuth()
const members = ref(30)
const { data } = await useFetch<Api<PricingInfo>>('/api/pricing')
const p = computed(() => data.value!.data)
const q = computed<Partial<PriceQuote>>(() => {
  const n = Math.max(0, Math.floor(Number(members.value) || 0))
  if (n <= p.value.freeLimit) return { free: true }
  const t = p.value.tiers.find((x) => n <= x.upTo)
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
</script>

<style scoped>
.pricing {
  display: grid;
  gap: var(--space-6);
  align-items: start;
}
@media (min-width: 900px) {
  .pricing {
    grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
  }
}
.stepper {
  display: grid;
  grid-template-columns: auto minmax(0, 1fr) auto;
  gap: var(--space-2);
  max-width: 260px;
}
.stepper input {
  text-align: center;
  font-size: 18px;
  font-weight: 600;
}
.price {
  padding: var(--space-4);
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  display: grid;
  gap: var(--space-1);
}
.price__value {
  font-family: var(--font-display);
  font-size: 40px;
  line-height: 46px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
}
.price__unit {
  font-size: 18px;
  color: var(--ink-muted);
  font-family: var(--font-sans);
}
tr.current td {
  background: var(--brand-soft);
}
@media (max-width: 639px) {
  tr.current {
    border-color: var(--brand) !important;
  }
  tr.current td {
    background: none;
  }
}
</style>
