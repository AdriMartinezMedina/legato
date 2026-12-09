<template>
  <div class="signup">
    <EmptyState
      v-if="error && !info"
      icon="landmark"
      title="Sociedad no encontrada"
      :text="error"
    />
    <template v-else-if="info">
      <header class="stack-sm">
        <p class="overline">Alta de socio</p>
        <h1>{{ info.name }}</h1>
        <p v-if="info.locality" class="page-header__sub">
          <AppIcon name="pin" :size="16" style="vertical-align: -3px" /> {{ info.locality }}
        </p>
        <p v-if="info.welcome" class="pre" style="margin-top: 8px">{{ info.welcome }}</p>
      </header>

      <div v-if="done" class="card stack" role="status">
        <span class="empty__icon" style="background: var(--success-soft); color: var(--success)"
          ><AppIcon name="check" :size="24"
        /></span>
        <h2>Solicitud enviada</h2>
        <p class="muted">La junta la revisará y te avisará por email.</p>
      </div>
      <form v-else class="card stack" @submit.prevent="send">
        <h2 class="card__title">Tus datos</h2>
        <div class="form-grid">
          <div class="field span-2">
            <label for="s-name">Nombre completo</label>
            <input id="s-name" v-model="f.fullName" required minlength="2" autocomplete="name" />
          </div>
          <div class="field">
            <label for="s-email">Email</label>
            <input id="s-email" v-model="f.email" type="email" required autocomplete="email" />
          </div>
          <div class="field">
            <label for="s-phone">Teléfono <span class="muted">(opcional)</span></label>
            <input id="s-phone" v-model="f.phone" type="tel" autocomplete="tel" />
          </div>
          <div class="field">
            <label for="s-nif">NIF <span class="muted">(opcional)</span></label>
            <input id="s-nif" v-model="f.nif" />
          </div>
          <div class="field">
            <label for="s-address">Dirección <span class="muted">(opcional)</span></label>
            <input id="s-address" v-model="f.address" autocomplete="street-address" />
          </div>
        </div>

        <fieldset v-if="info.plans?.length" class="plans">
          <legend class="label">Cuota</legend>
          <label :class="['radio-card', !f.planId && 'on']">
            <input v-model="f.planId" type="radio" name="plan" value="" />
            <span class="grow">Sin elegir</span>
          </label>
          <label
            v-for="p in info.plans"
            :key="p.id"
            :class="['radio-card', f.planId === p.id && 'on']"
          >
            <input v-model="f.planId" type="radio" name="plan" :value="p.id" />
            <span class="grow">{{ p.name }}</span>
            <strong class="num">{{ eur(p.amountCents) }}/{{ INTERVAL_UNIT[p.interval] }}</strong>
          </label>
        </fieldset>

        <div class="field">
          <label for="s-iban"
            >IBAN para la domiciliación <span class="muted">(opcional)</span></label
          >
          <input id="s-iban" v-model="f.iban" autocomplete="off" />
        </div>
        <label class="check">
          <input v-model="f.accept" type="checkbox" />
          <span
            >Acepto las condiciones y autorizo el tratamiento de mis datos y, si indico IBAN, la
            domiciliación de las cuotas.</span
          >
        </label>
        <p v-if="error" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ error }}
        </p>
        <button class="btn btn--primary" :disabled="!f.accept">Solicitar alta</button>
      </form>
    </template>
  </div>
</template>

<script setup lang="ts">
const username = useRoute().params.username as string
const { data, error: fetchError } = await useFetch<Api<PublicSociety>>(
  `/api/public/societies/${username}`,
)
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
async function send() {
  error.value = ''
  const body: Partial<typeof f> = { ...f }
  for (const k of ['phone', 'nif', 'address', 'planId', 'iban'] as const)
    if (!body[k]) delete body[k]
  try {
    await $fetch(`/api/public/societies/${username}/join`, { method: 'POST', body })
    done.value = true
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<style scoped>
.signup {
  max-width: 640px;
  margin: 0 auto;
  display: grid;
  gap: var(--space-6);
}
.plans {
  border: 0;
  padding: 0;
  margin: 0;
  display: grid;
  gap: var(--space-2);
  min-width: 0;
}
.plans .label {
  font-size: 14px;
  font-weight: 550;
  margin-bottom: 6px;
  padding: 0;
}
</style>
