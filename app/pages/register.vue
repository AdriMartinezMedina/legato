<template>
  <AuthLayout
    title="Crear cuenta"
    subtitle="Pon en marcha tu agrupación en un minuto, gratis para grupos pequeños."
  >
    <form class="stack" @submit.prevent="submit">
      <div class="field">
        <label for="reg-name">Nombre</label>
        <input id="reg-name" v-model="name" required autocomplete="name" />
      </div>
      <div class="field">
        <label for="reg-email">Email</label>
        <input id="reg-email" v-model="email" type="email" required autocomplete="email" />
      </div>
      <div class="field">
        <label for="reg-password">Contraseña</label>
        <input
          id="reg-password"
          v-model="password"
          type="password"
          minlength="8"
          required
          autocomplete="new-password"
          aria-describedby="reg-password-hint"
        />
        <span id="reg-password-hint" class="hint">Mínimo 8 caracteres.</span>
      </div>
      <label class="check">
        <input v-model="minor" type="checkbox" data-testid="reg-minor" />
        <span>Tengo menos de 14 años</span>
      </label>
      <fieldset v-if="minor" class="fs stack-sm">
        <legend class="overline">Tu madre, padre o tutor</legend>
        <p class="hint">
          Le enviaremos un email para que autorice tu cuenta. Hasta entonces no podrás unirte a
          ninguna agrupación.
        </p>
        <div class="field">
          <label for="reg-guardian-name">Nombre</label>
          <input id="reg-guardian-name" v-model="guardianName" required autocomplete="off" />
        </div>
        <div class="field">
          <label for="reg-guardian-email">Email</label>
          <input
            id="reg-guardian-email"
            v-model="guardianEmail"
            type="email"
            required
            autocomplete="off"
          />
        </div>
      </fieldset>
      <label class="check">
        <input v-model="acceptTerms" type="checkbox" required data-testid="reg-terms" />
        <span>
          Acepto los <NuxtLink to="/legal/terminos" target="_blank">términos de uso</NuxtLink> y la
          <NuxtLink to="/legal/privacidad" target="_blank">política de privacidad</NuxtLink>.
        </span>
      </label>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <button class="btn btn--primary btn--block" :disabled="busy">
        {{ busy ? 'Creando cuenta…' : 'Registrarme' }}
      </button>
    </form>
    <p class="muted" style="text-align: center">
      ¿Ya tienes cuenta? <NuxtLink to="/login">Entra</NuxtLink>
    </p>
  </AuthLayout>
</template>

<script setup lang="ts">
const { user } = useAuth()
const name = ref(''),
  email = ref(''),
  password = ref(''),
  acceptTerms = ref(false),
  minor = ref(false),
  guardianName = ref(''),
  guardianEmail = ref(''),
  error = ref(''),
  busy = ref(false)
async function submit() {
  busy.value = true
  error.value = ''
  try {
    const r = await $fetch<Api<SessionUser>>('/api/auth/register', {
      method: 'POST',
      body: {
        name: name.value,
        email: email.value,
        password: password.value,
        acceptTerms: acceptTerms.value,
        minor: minor.value,
        ...(minor.value
          ? { guardianName: guardianName.value, guardianEmail: guardianEmail.value }
          : {}),
      },
    })
    user.value = r.data
    await navigateTo('/')
  } catch (e) {
    error.value = errorMessage(e)
  } finally {
    busy.value = false
  }
}
</script>
