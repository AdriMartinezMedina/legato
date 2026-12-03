<template>
  <div class="narrow">
    <div v-if="error && !info">
      <h1>Sociedad no encontrada</h1>
      <p class="muted">{{ error }}</p>
    </div>
    <div v-else-if="info">
      <h1>{{ info.name }}</h1>
      <p class="muted">{{ info.locality }}</p>
      <p v-if="info.welcome" style="white-space: pre-wrap">{{ info.welcome }}</p>
      <p v-if="done" class="card">
        ¡Solicitud enviada! La junta la revisará y te avisará por email.
      </p>
      <form v-else class="card" @submit.prevent="send">
        <label>Nombre completo<input v-model="f.fullName" required minlength="2" /></label>
        <label>Email<input v-model="f.email" type="email" required /></label>
        <label>Teléfono<input v-model="f.phone" /></label>
        <label>NIF<input v-model="f.nif" /></label>
        <label>Dirección<input v-model="f.address" /></label>
        <label
          >Cuota
          <select v-model="f.planId">
            <option value="">Sin elegir</option>
            <option v-for="p in info.plans" :key="p.id" :value="p.id">
              {{ p.name }} · {{ eur(p.amountCents) }}/{{ unit[p.interval] }}
            </option>
          </select>
        </label>
        <label
          >IBAN para la domiciliación (opcional)<input v-model="f.iban" autocomplete="off"
        /></label>
        <label class="row"
          ><input v-model="f.accept" type="checkbox" /> Acepto las condiciones y autorizo el
          tratamiento de mis datos y, si indico IBAN, la domiciliación de las cuotas.</label
        >
        <p v-if="error" class="error">{{ error }}</p>
        <button class="primary" :disabled="!f.accept">Solicitar alta</button>
      </form>
    </div>
  </div>
</template>

<script setup lang="ts">
const username = useRoute().params.username as string
const { data, error: fetchError } = await useFetch<any>(`/api/public/societies/${username}`)
const info = computed(() => data.value?.data)
const error = ref(fetchError.value ? 'Esta sociedad no admite altas online.' : '')
const done = ref(false)
const f = reactive({
  fullName: '',
  email: '',
  phone: '',
  nif: '',
  address: '',
  planId: '',
  iban: '',
  accept: false,
})
const unit: Record<string, string> = { year: 'año', quarter: 'trimestre', month: 'mes' }
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
async function send() {
  error.value = ''
  const body: any = { ...f }
  for (const k of ['phone', 'nif', 'address', 'planId', 'iban']) if (!body[k]) delete body[k]
  try {
    await $fetch(`/api/public/societies/${username}/join`, { method: 'POST', body })
    done.value = true
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>
