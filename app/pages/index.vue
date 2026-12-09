<template>
  <div class="page">
    <PageHeader
      title="Mis agrupaciones"
      subtitle="Elige una agrupación para ver su agenda, sus músicos y su repertorio."
    >
      <template #actions>
        <button type="button" class="btn" @click="joinOpen = true">
          <AppIcon name="link" />Unirme con código
        </button>
        <button type="button" class="btn btn--primary" @click="createOpen = true">
          <AppIcon name="plus" />Crear agrupación
        </button>
      </template>
    </PageHeader>

    <div v-if="groups?.length" class="grid">
      <NuxtLink v-for="g in groups" :key="g.id" :to="`/groups/${g.id}`" class="card group-card">
        <span class="avatar avatar--square avatar--lg">{{ initials(g.displayName) }}</span>
        <span class="grow stack-sm" style="gap: 2px">
          <span class="group-card__name">{{ g.displayName }}</span>
          <span class="muted">{{
            [g.musicStyle || 'Agrupación', g.locality].filter(Boolean).join(' · ')
          }}</span>
          <span class="row" style="margin-top: 6px">
            <span class="badge">
              <AppIcon name="users" :size="14" />{{ g.memberCount }}
              {{ g.memberCount === 1 ? 'miembro' : 'miembros' }}
            </span>
            <span :class="['badge', g.role === 'admin' && 'badge--brand']">{{
              ROLE_LABEL[g.role] ?? g.role
            }}</span>
          </span>
        </span>
        <AppIcon name="chevron_right" class="group-card__chevron" />
      </NuxtLink>
    </div>
    <EmptyState
      v-else
      icon="music"
      title="Aún no perteneces a ninguna agrupación"
      text="Crea la tuya o únete con el código de invitación que te haya pasado tu director."
    >
      <div class="actions" style="justify-content: center">
        <button type="button" class="btn btn--primary" @click="createOpen = true">
          Crear agrupación
        </button>
        <button type="button" class="btn" @click="joinOpen = true">Unirme con código</button>
      </div>
    </EmptyState>

    <AppDialog v-model:open="createOpen" title="Crear agrupación" form @submit="create">
      <div class="field">
        <label for="g-name">Nombre</label>
        <input id="g-name" v-model="form.displayName" required minlength="2" />
      </div>
      <div class="form-grid">
        <div class="field">
          <label for="g-style">Estilo</label>
          <input id="g-style" v-model="form.musicStyle" placeholder="Banda, coro, orquesta…" />
        </div>
        <div class="field">
          <label for="g-locality">Localidad</label>
          <input id="g-locality" v-model="form.locality" />
        </div>
      </div>
      <div class="field">
        <label for="g-ref">Código de referido (opcional)</label>
        <input id="g-ref" v-model="form.referralCode" aria-describedby="g-ref-hint" />
        <span id="g-ref-hint" class="hint"
          >Si otra agrupación te ha invitado, ambas obtenéis un descuento.</span
        >
      </div>
      <p class="hint">
        Al crearla, la agrupación será responsable de los datos de sus músicos y socios, y Legato
        los tratará como encargado según el
        <NuxtLink to="/legal/dpa" target="_blank">contrato de encargo del tratamiento</NuxtLink>.
      </p>
      <p v-if="createError" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ createError }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="createOpen = false">Cancelar</button>
        <button class="btn btn--primary">Crear</button>
      </template>
    </AppDialog>

    <AppDialog
      v-model:open="joinOpen"
      title="Unirme con código"
      description="Pide el código de invitación a la administración de tu agrupación."
      size="narrow"
      form
      @submit="join"
    >
      <div class="field">
        <label for="g-code">Código de invitación</label>
        <input id="g-code" v-model="code" required autocomplete="off" />
      </div>
      <p v-if="joinError" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ joinError }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="joinOpen = false">Cancelar</button>
        <button class="btn btn--primary">Unirme</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data: res } = await useFetch<Api<GroupListItem[]>>('/api/groups', { headers })
const groups = computed(() => res.value?.data)
const form = reactive({ displayName: '', musicStyle: '', locality: '', referralCode: '' })
const code = ref(''),
  createError = ref(''),
  joinError = ref(''),
  createOpen = ref(false),
  joinOpen = ref(false)

async function create() {
  createError.value = ''
  try {
    const body = Object.fromEntries(Object.entries(form).filter(([, v]) => v))
    const r = await $fetch<Api<{ id: string }>>('/api/groups', { method: 'POST', body })
    await navigateTo(`/groups/${r.data.id}`)
  } catch (e) {
    createError.value = errorMessage(e)
  }
}
async function join() {
  joinError.value = ''
  try {
    const r = await $fetch<Api<{ groupId: string }>>('/api/groups/join', {
      method: 'POST',
      body: { code: code.value.trim() },
    })
    await navigateTo(`/groups/${r.data.groupId}`)
  } catch (e) {
    joinError.value = errorMessage(e)
  }
}
</script>

<style scoped>
.group-card {
  display: flex;
  gap: var(--space-4);
  align-items: flex-start;
}
.group-card__name {
  font-family: var(--font-display);
  font-size: 20px;
  line-height: 26px;
  font-weight: 600;
}
.group-card__chevron {
  color: var(--ink-muted);
  align-self: center;
}
</style>
