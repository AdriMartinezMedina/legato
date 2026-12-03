<template>
  <div>
    <h2>Pagos</h2>
    <template v-if="canManage">
      <div v-if="summary" class="grid">
        <div v-for="(s, cur) in summary" :key="cur" class="card">
          <h3>{{ s.balance }} {{ cur }}</h3>
          <p class="muted">
            Balance · pendiente de pagar {{ s.expense.pending }} · pendiente de cobrar
            {{ s.income.pending }}
          </p>
        </div>
      </div>
      <form class="card" @submit.prevent="create">
        <div class="grid">
          <label
            >Tipo<select v-model="form.type">
              <option value="expense">Gasto</option>
              <option value="income">Ingreso</option>
            </select></label
          >
          <label>Concepto<input v-model="form.concept" required /></label>
          <label
            >Importe (€)<input
              v-model.number="form.amount"
              type="number"
              step="0.01"
              min="0.01"
              required
          /></label>
          <label
            >Músico
            <select v-model="form.membershipId">
              <option value="">—</option>
              <option v-for="m in members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
            </select>
          </label>
        </div>
        <p v-if="error" class="error">{{ error }}</p>
        <button class="primary">Añadir pago</button>
      </form>
    </template>
    <table>
      <thead>
        <tr>
          <th>Concepto</th>
          <th>Músico</th>
          <th>Importe</th>
          <th>Estado</th>
          <th v-if="canManage" />
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in payments" :key="p.id">
          <td>{{ p.concept }}</td>
          <td>{{ p.memberName || '—' }}</td>
          <td>{{ p.type === 'expense' ? '-' : '+' }}{{ p.amount }} {{ p.currency }}</td>
          <td>{{ p.status }}</td>
          <td v-if="canManage">
            <button v-if="p.status === 'pending'" @click="setStatus(p, 'paid')">
              Marcar pagado
            </button>
          </td>
        </tr>
      </tbody>
    </table>
    <p v-if="!payments?.length" class="muted">Sin pagos.</p>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/payments`, { headers })
const payments = computed(() => data.value?.data as any[])
const summary = ref<any>(null)
const members = ref<any[]>([])
// Si el admin no tiene el permiso Payments, el resumen devuelve 403 y simplemente no se muestra
const canManage = ref(false)
async function loadAdmin() {
  if (!isAdmin.value) return
  try {
    summary.value = (await $fetch<any>(`/api/groups/${id}/payments/summary`)).data
    members.value = (await $fetch<any>(`/api/groups/${id}/members`)).data
    canManage.value = true
  } catch {
    canManage.value = false
  }
}
await loadAdmin()

const form = reactive({ type: 'expense', concept: '', amount: 0, membershipId: '' })
const error = ref('')
async function create() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/payments`, {
      method: 'POST',
      body: { ...form, membershipId: form.membershipId || undefined },
    })
    form.concept = ''
    form.amount = 0
    await Promise.all([refresh(), loadAdmin()])
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function setStatus(p: any, status: string) {
  await $fetch(`/api/groups/${id}/payments/${p.id}`, { method: 'PATCH', body: { status } })
  await Promise.all([refresh(), loadAdmin()])
}
</script>
