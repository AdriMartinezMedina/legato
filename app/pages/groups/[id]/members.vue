<template>
  <div class="page">
    <PageHeader title="Músicos" :subtitle="`${members?.length ?? 0} en la agrupación`">
      <template v-if="isAdmin" #actions>
        <button v-if="group.inviteCode" type="button" class="btn" @click="inviteOpen = true">
          <AppIcon name="link" />Invitar
        </button>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="addOpen = true">
          <AppIcon name="user_plus" />Añadir músico
        </button>
      </template>
    </PageHeader>

    <div v-if="sections.length > 1" class="chips" role="group" aria-label="Filtrar por familia">
      <button type="button" class="chip" :aria-pressed="!filter" @click="filter = ''">
        Todos · {{ members?.length }}
      </button>
      <button
        v-for="s in sections"
        :key="s.name"
        type="button"
        class="chip"
        :aria-pressed="filter === s.name"
        @click="filter = filter === s.name ? '' : s.name"
      >
        <span class="swatch" :style="{ background: s.color }" />{{ s.name }} · {{ s.items.length }}
      </button>
    </div>

    <p v-if="error" class="notice notice--danger" role="alert">
      <AppIcon name="alert" />{{ error }}
    </p>

    <section v-for="s in shownSections" :key="s.name" class="stack-sm">
      <h2 class="overline">{{ s.name }} · {{ s.items.length }}</h2>
      <ul class="rows">
        <li v-for="m in s.items" :key="m.id" class="member">
          <MemberAvatar :name="m.displayName" :instrument="m.mainInstrumentId" />
          <span class="grow stack-sm" style="gap: 0">
            <span class="title">
              {{ m.displayName }}
              <span v-if="m.id === group.membership.id" class="muted">(tú)</span>
            </span>
            <span class="muted">{{
              instrumentLabel(m.mainInstrumentId) || 'Sin instrumento'
            }}</span>
          </span>
          <span class="row member__badges">
            <span v-if="!m.registered" class="badge">Sin cuenta</span>
            <span :class="['badge', m.role === 'admin' && 'badge--brand']">{{ roleLabel(m) }}</span>
          </span>
          <span v-if="(isOwner && m.registered) || canRemove(m)" class="actions member__actions">
            <button
              v-if="isOwner && m.registered"
              type="button"
              class="btn btn--ghost btn--sm"
              @click="openPermissions(m)"
            >
              <AppIcon name="shield" :size="16" />Permisos
            </button>
            <button
              v-if="canRemove(m)"
              type="button"
              class="btn btn--ghost btn--sm text-danger"
              @click="remove(m)"
            >
              {{ m.id === group.membership.id ? 'Salir' : 'Quitar' }}
            </button>
          </span>
        </li>
      </ul>
    </section>
    <EmptyState
      v-if="!members?.length"
      icon="users"
      title="Todavía no hay músicos"
      text="Comparte el código de invitación o añade a los músicos sin cuenta."
    />

    <button v-if="isAdmin" type="button" class="fab" @click="addOpen = true">
      <AppIcon name="user_plus" />Añadir músico
    </button>

    <AppDialog
      v-model:open="addOpen"
      title="Añadir músico sin cuenta"
      description="Para quien no usa la app: podrás convocarle y pasarle lista igualmente."
      size="narrow"
      form
      @submit="add"
    >
      <div class="field">
        <label for="m-name">Nombre</label>
        <input id="m-name" v-model="name" required />
      </div>
      <div class="field">
        <label for="m-instrument">Instrumento</label>
        <select id="m-instrument" v-model="instrument">
          <option value="">Sin instrumento</option>
          <option v-for="i in instruments" :key="i.id" :value="i.id">
            {{ instrumentLabel(i.id) }}
          </option>
        </select>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="addOpen = false">Cancelar</button>
        <button class="btn btn--primary">Añadir</button>
      </template>
    </AppDialog>

    <AppDialog
      v-model:open="inviteOpen"
      title="Invitar músicos"
      description="Comparte este código: cada músico lo introduce en «Unirme con código» al crear su cuenta."
      size="narrow"
    >
      <CopyField :value="group.inviteCode || ''" />
    </AppDialog>

    <AppDialog
      :open="!!editing"
      :title="`Permisos de ${editing?.displayName ?? ''}`"
      form
      @update:open="(v) => !v && (editing = null)"
      @submit="save"
    >
      <fieldset class="perm">
        <legend class="label">Rol</legend>
        <div class="seg seg--block" role="group" aria-label="Rol">
          <button
            v-for="r in ROLES"
            :key="r.id"
            type="button"
            :aria-pressed="draft.role === r.id"
            @click="draft.role = r.id"
          >
            {{ r.label }}
          </button>
        </div>
      </fieldset>
      <fieldset v-if="draft.role === 'admin'" class="perm">
        <legend class="label">Qué puede gestionar</legend>
        <div class="perm__grid">
          <label v-for="p in PERMS" :key="p.id" class="check">
            <input v-model="draft.permissions" type="checkbox" :value="p.id" /> {{ p.label }}
          </label>
        </div>
        <p class="muted">«Propietario» da control total, incluida la gestión de permisos.</p>
      </fieldset>
      <p v-if="error" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ error }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="editing = null">Cancelar</button>
        <button class="btn btn--primary">Guardar</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const { ask, toast } = useUi()
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<GroupMember[]>>(`/api/groups/${id}/members`, {
  headers,
})
const { data: ins } = await useFetch<Api<Instrument[]>>('/api/instruments')
const members = computed(() => data.value?.data)
const instruments = computed(() => ins.value?.data)
const name = ref(''),
  instrument = ref(''),
  error = ref(''),
  editing = ref<GroupMember | null>(null),
  addOpen = ref(false),
  inviteOpen = ref(false),
  filter = ref('')
const draft = reactive<{ role: string; permissions: string[] }>({ role: 'member', permissions: [] })

const ROLES = [
  { id: 'member', label: 'Músico' },
  { id: 'guest', label: 'Invitado' },
  { id: 'admin', label: 'Administración' },
]
const PERMS = [
  { id: 'Owner', label: 'Propietario (todo)' },
  { id: 'Events', label: 'Eventos' },
  { id: 'Members', label: 'Miembros' },
  { id: 'Repertoire', label: 'Repertorio' },
  { id: 'Payments', label: 'Pagos' },
  { id: 'Communications', label: 'Comunicaciones' },
  { id: 'Inventory', label: 'Inventario' },
  { id: 'Offers', label: 'Vacantes' },
]
const mine = computed(() => props.group?.membership)
const isOwner = computed(
  () =>
    mine.value?.role === 'admin' &&
    (!mine.value.permissions.length || mine.value.permissions.includes('Owner')),
)
const roleLabel = (m: GroupMember) =>
  m.role === 'admin'
    ? !m.permissions?.length || m.permissions.includes('Owner')
      ? 'Propietario'
      : 'Admin. parcial'
    : (ROLE_LABEL[m.role] ?? m.role)
const canRemove = (m: GroupMember) => m.id === mine.value?.id || isAdmin.value

const sections = computed(() => {
  const map = new Map<string, GroupMember[]>()
  for (const m of members.value ?? []) {
    const s = instrumentSection(m.mainInstrumentId) || 'Sin instrumento'
    if (!map.has(s)) map.set(s, [])
    map.get(s)!.push(m)
  }
  const order = [...SECTION_ORDER, 'Sin instrumento']
  return [...map]
    .sort((a, b) => order.indexOf(a[0]) - order.indexOf(b[0]))
    .map(([name, items]) => ({ name, items, color: sectionColor(items[0]?.mainInstrumentId) }))
})
const shownSections = computed(() =>
  filter.value ? sections.value.filter((s) => s.name === filter.value) : sections.value,
)

async function add() {
  try {
    await $fetch(`/api/groups/${id}/members`, {
      method: 'POST',
      body: { displayName: name.value, mainInstrumentId: instrument.value || undefined },
    })
    name.value = ''
    addOpen.value = false
    await refresh()
  } catch (e) {
    toast(errorMessage(e), true)
  }
}
function openPermissions(m: GroupMember) {
  error.value = ''
  draft.role = m.role
  draft.permissions = [...(m.permissions ?? [])]
  editing.value = m
}
async function save() {
  const m = editing.value
  if (!m) return
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/members/${m.id}`, {
      method: 'PATCH',
      body: { role: draft.role, permissions: draft.permissions },
    })
    editing.value = null
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function remove(m: GroupMember) {
  const self = m.id === mine.value?.id
  const ok = await ask({
    title: self ? '¿Salir de la agrupación?' : `¿Quitar a ${m.displayName}?`,
    message: self
      ? 'Dejarás de ver su agenda y su repertorio. Podrás volver con el código de invitación.'
      : 'Dejará de recibir convocatorias de esta agrupación.',
    confirmLabel: self ? 'Salir' : 'Quitar',
    danger: true,
  })
  if (!ok) return
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/members/${m.id}`, { method: 'DELETE' })
    if (self) await navigateTo('/')
    else await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>

<style scoped>
.swatch {
  width: 10px;
  height: 10px;
  border-radius: 50%;
}
.member {
  flex-wrap: nowrap !important;
}
.perm {
  border: 0;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-2);
}
.perm .label {
  font-size: 14px;
  font-weight: 550;
  padding: 0;
  margin-bottom: var(--space-2);
}
.perm__grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  column-gap: var(--space-4);
}
.perm__grid .check {
  min-height: 36px;
  padding: 6px 0;
}
@media (max-width: 639px) {
  .member {
    flex-wrap: wrap !important;
  }
  .member .grow {
    flex-basis: calc(100% - 52px);
  }
  .member__badges {
    margin-left: 48px;
  }
  .member__actions {
    width: 100%;
    justify-content: flex-end;
    border-top: 1px solid var(--line);
    padding-top: var(--space-2);
  }
}
</style>
