<template>
  <div class="page">
    <PageHeader
      title="Pagos"
      :subtitle="canManage ? 'Gastos e ingresos de la agrupación.' : 'Tus pagos con la agrupación.'"
    >
      <template v-if="canManage && !isDesktop" #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="formOpen = true">
          <AppIcon name="plus" />Nuevo movimiento
        </button>
      </template>
    </PageHeader>

    <div v-if="canManage && summary" class="stats">
      <template v-for="(s, cur) in summary" :key="cur">
        <StatCard :value="money(s.balance, String(cur))" label="Balance" />
        <StatCard :value="money(s.expense.pending, String(cur))" label="Pendiente de pagar" />
        <StatCard :value="money(s.income.pending, String(cur))" label="Pendiente de cobrar" />
      </template>
    </div>

    <div :class="['payments', canManage && isDesktop && 'with-form']">
      <div class="stack-sm">
        <div v-if="payments?.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Concepto</th>
                <th>Músico</th>
                <th class="n">Importe</th>
                <th>Estado</th>
                <th v-if="canManage"><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in payments" :key="p.id">
                <td class="primary-cell">
                  <span class="row" style="flex-wrap: nowrap">
                    <span :class="['kind', p.type]" aria-hidden="true"
                      ><AppIcon :name="p.type === 'expense' ? 'minus' : 'plus'" :size="14"
                    /></span>
                    {{ p.concept }}
                  </span>
                </td>
                <td data-label="Músico">{{ p.memberName || '—' }}</td>
                <td
                  class="n"
                  data-label="Importe"
                  :class="p.type === 'expense' ? 'text-danger' : 'text-success'"
                >
                  <span class="sr-only">{{ p.type === 'expense' ? 'Gasto' : 'Ingreso' }}: </span
                  >{{ p.type === 'expense' ? '−' : '+' }}{{ money(p.amount, p.currency) }}
                </td>
                <td data-label="Estado"><StatusBadge kind="payment" :value="p.status" /></td>
                <td v-if="canManage" class="actions-cell" data-label="">
                  <button
                    v-if="p.status === 'pending'"
                    type="button"
                    class="btn btn--sm"
                    @click="setStatus(p, 'paid')"
                  >
                    <AppIcon name="check" :size="16" />Marcar pagado
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState
          v-else
          icon="euro"
          title="Sin pagos"
          :text="
            canManage
              ? 'Registra gastos (partituras, transporte…) e ingresos (cuotas, actuaciones).'
              : 'Aquí verás tus pagos pendientes y pagados.'
          "
        />
      </div>

      <form v-if="canManage && isDesktop" class="card stack side-form" @submit.prevent="create">
        <h2 class="card__title">Nuevo movimiento</h2>
        <PaymentFields v-model="form" :members="members" />
        <p v-if="error" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ error }}
        </p>
        <button class="btn btn--primary">Añadir pago</button>
      </form>
    </div>

    <button v-if="canManage" type="button" class="fab" @click="formOpen = true">
      <AppIcon name="plus" />Nuevo movimiento
    </button>

    <AppDialog
      v-if="canManage && !isDesktop"
      v-model:open="formOpen"
      title="Nuevo movimiento"
      form
      @submit="create"
    >
      <PaymentFields v-model="form" :members="members" />
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="formOpen = false">Cancelar</button>
        <button class="btn btn--primary">Añadir pago</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const isDesktop = useIsDesktop()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<Payment[]>>(`/api/groups/${id}/payments`, { headers })
const payments = computed(() => data.value?.data)
const summary = ref<PaymentSummary | null>(null)
const members = ref<GroupMember[]>([])
// Si el admin no tiene el permiso Payments, el resumen devuelve 403 y simplemente no se muestra
const canManage = ref(false)
async function loadAdmin() {
  if (!isAdmin.value) return
  try {
    summary.value = (
      await $fetch<Api<PaymentSummary>>(`/api/groups/${id}/payments/summary`, { headers })
    ).data
    members.value = (
      await $fetch<Api<GroupMember[]>>(`/api/groups/${id}/members`, { headers })
    ).data
    canManage.value = true
  } catch {
    canManage.value = false
  }
}
await loadAdmin()

const form = ref({ type: 'expense', concept: '', amount: 0, membershipId: '' })
const error = ref(''),
  formOpen = ref(false)
async function create() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/payments`, {
      method: 'POST',
      body: { ...form.value, membershipId: form.value.membershipId || undefined },
    })
    form.value = { ...form.value, concept: '', amount: 0 }
    formOpen.value = false
    await Promise.all([refresh(), loadAdmin()])
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function setStatus(p: Payment, status: string) {
  await $fetch(`/api/groups/${id}/payments/${p.id}`, { method: 'PATCH', body: { status } })
  await Promise.all([refresh(), loadAdmin()])
}
</script>

<style scoped>
.payments {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}
.payments.with-form {
  grid-template-columns: minmax(0, 1fr) 340px;
}
.side-form {
  position: sticky;
  top: var(--space-6);
}
.kind {
  display: inline-grid;
  place-items: center;
  width: 24px;
  height: 24px;
  border-radius: 50%;
  flex: none;
}
.kind.expense {
  background: var(--danger-soft);
  color: var(--danger);
}
.kind.income {
  background: var(--success-soft);
  color: var(--success);
}
</style>
