<template>
  <div v-if="b" class="page">
    <PageHeader
      title="Plan y facturación"
      subtitle="Tu plan de Legato según el número de miembros."
    />

    <p v-if="route.query.checkout === 'ok'" class="notice notice--success" role="status">
      <AppIcon name="check" />Gracias: en cuanto el pago se confirme, el plan se activará.
    </p>

    <div class="billing">
      <section class="card stack">
        <div class="row between">
          <h2 class="card__title">Plan actual</h2>
          <StatusBadge kind="plan" :value="b.plan" dot />
        </div>
        <div class="usage">
          <p>
            <span class="usage__value">{{ b.members }}</span>
            <span class="muted">
              {{ b.members === 1 ? 'miembro activo' : 'miembros activos'
              }}<template v-if="b.tierMax"> de {{ b.tierMax }}</template></span
            >
          </p>
          <div
            v-if="b.tierMax"
            class="bar"
            role="progressbar"
            :aria-valuenow="b.members"
            aria-valuemin="0"
            :aria-valuemax="b.tierMax"
            aria-label="Miembros usados del plan"
          >
            <span :style="{ width: Math.min(100, (b.members / b.tierMax) * 100) + '%' }" />
          </div>
        </div>
        <p v-if="b.plan === 'trial'" class="muted">
          La prueba termina el {{ fmtDay(b.trialEndsAt) }}.
        </p>
        <p v-if="b.plan === 'active'" class="muted">
          Cubre hasta {{ b.tierMax }} miembros<template v-if="b.currentPeriodEnd">
            · se renueva el {{ fmtDay(b.currentPeriodEnd) }}</template
          >.
        </p>
        <p v-if="!b.covered" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />Necesitas un plan de pago para añadir más miembros.
        </p>

        <div v-if="!b.quote.free && !b.quote.custom" class="options">
          <button type="button" class="option option--best" @click="checkout('year')">
            <span class="badge badge--success">2 meses gratis</span>
            <span class="option__label">Anual</span>
            <span class="option__price">{{ eur(b.quote.yearly ?? 0) }}<small>/año</small></span>
          </button>
          <button type="button" class="option" @click="checkout('month')">
            <span class="option__label">Mensual</span>
            <span class="option__price">{{ eur(b.quote.monthly ?? 0) }}<small>/mes</small></span>
          </button>
        </div>
        <div v-if="b.hasCustomer">
          <button type="button" class="btn" @click="portal">
            <AppIcon name="settings" />Gestionar suscripción
          </button>
        </div>
        <p v-if="error" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ error }}
        </p>
      </section>

      <section class="card stack">
        <h2 class="card__title row"><AppIcon name="gift" :size="20" />Referidos</h2>
        <p class="muted">
          Comparte tu código con otra agrupación: cuando pague su plan, las dos obtenéis un
          descuento.
        </p>
        <div class="field">
          <span class="label">Tu código</span>
          <CopyField :value="b.referral.code" />
        </div>
        <div class="stats">
          <StatCard :value="b.referral.invited" label="Invitadas" />
          <StatCard :value="b.referral.rewarded" label="Con recompensa" />
        </div>
        <p>
          Crédito disponible: <strong class="num">{{ eur(b.referral.creditCents) }}</strong>. Se
          descuenta en tu próximo pago.
        </p>
      </section>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const route = useRoute()
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<Api<BillingInfo>>(`/api/groups/${id}/billing`, { headers })
const b = computed(() => data.value?.data)
const error = ref('')
async function go(path: string, body?: Record<string, unknown>) {
  error.value = ''
  try {
    const r = await $fetch<Api<{ url: string }>>(path, { method: 'POST', body })
    window.location.href = r.data.url
  } catch (e) {
    error.value = errorMessage(e)
  }
}
const checkout = (interval: string) => go(`/api/groups/${id}/billing/checkout`, { interval })
const portal = () => go(`/api/groups/${id}/billing/portal`)
</script>

<style scoped>
.billing {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}
@media (min-width: 900px) {
  .billing {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
}
.usage {
  display: grid;
  gap: var(--space-2);
}
.usage__value {
  font-family: var(--font-display);
  font-size: 36px;
  line-height: 40px;
  font-weight: 500;
  font-variant-numeric: tabular-nums;
  margin-right: 6px;
}
.options {
  display: grid;
  gap: var(--space-3);
}
@media (min-width: 640px) {
  .options {
    grid-template-columns: 1fr 1fr;
  }
}
.option {
  display: grid;
  gap: var(--space-1);
  justify-items: start;
  align-content: start;
  padding: var(--space-4);
  border: 1px solid var(--line-control);
  border-radius: var(--radius-md);
  background: var(--surface);
  color: var(--ink);
  font: inherit;
  text-align: left;
  cursor: pointer;
}
.option:hover {
  background: var(--surface-hover);
}
.option--best {
  border-color: var(--brand);
  box-shadow: inset 0 0 0 1px var(--brand);
}
.option__label {
  font-weight: 650;
}
.option__price {
  font-family: var(--font-display);
  font-size: 26px;
  line-height: 32px;
  font-variant-numeric: tabular-nums;
}
.option__price small {
  font-family: var(--font-sans);
  font-size: 14px;
  color: var(--ink-muted);
}
</style>
