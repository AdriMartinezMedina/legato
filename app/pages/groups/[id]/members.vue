<template>
  <div>
    <h2>Músicos ({{ members?.length }})</h2>
    <form v-if="isAdmin" class="row" @submit.prevent="add">
      <input v-model="name" placeholder="Añadir músico sin cuenta" required />
      <select v-model="instrument">
        <option value="">Instrumento</option>
        <option v-for="i in instruments" :key="i.id" :value="i.id">{{ i.id }}</option>
      </select>
      <button class="primary">Añadir</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <ul class="list">
      <li v-for="m in members" :key="m.id" style="flex-wrap: wrap">
        <span class="grow"
          >{{ m.displayName }} <span v-if="!m.registered" class="badge">sin cuenta</span></span
        >
        <span class="muted">{{ m.mainInstrumentId || '' }}</span>
        <span class="badge">{{ roleLabel(m) }}</span>
        <button v-if="isOwner && m.registered" style="margin: 0" @click="togglePermissions(m)">
          Permisos
        </button>
        <button v-if="canRemove(m)" class="danger" style="margin: 0" @click="remove(m)">
          {{ m.id === group.membership.id ? 'Salir' : 'Quitar' }}
        </button>
        <div v-if="editing === m.id" class="card" style="flex-basis: 100%">
          <label
            >Rol
            <select v-model="draft.role">
              <option value="member">Músico</option>
              <option value="guest">Invitado</option>
              <option value="admin">Administrador</option>
            </select>
          </label>
          <div v-if="draft.role === 'admin'">
            <label v-for="p in PERMS" :key="p.id" style="display: block">
              <input v-model="draft.permissions" type="checkbox" :value="p.id" /> {{ p.label }}
            </label>
            <p class="muted">«Propietario» da control total (incluida la gestión de permisos).</p>
          </div>
          <button class="primary" @click="save(m)">Guardar</button>
        </div>
      </li>
    </ul>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/members`, { headers })
const { data: ins } = await useFetch<any>('/api/instruments')
const members = computed(() => data.value?.data as any[])
const instruments = computed(() => ins.value?.data as any[])
const name = ref(''),
  instrument = ref(''),
  error = ref(''),
  editing = ref('')
const draft = reactive<{ role: string; permissions: string[] }>({ role: 'member', permissions: [] })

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
const roleLabel = (m: any) =>
  m.role === 'admin'
    ? !m.permissions?.length || m.permissions.includes('Owner')
      ? 'propietario'
      : 'admin parcial'
    : m.role
const canRemove = (m: any) => m.id === mine.value?.id || isAdmin.value

function open(m: any) {
  draft.role = m.role
  draft.permissions = [...(m.permissions ?? [])]
}
async function add() {
  await $fetch(`/api/groups/${id}/members`, {
    method: 'POST',
    body: { displayName: name.value, mainInstrumentId: instrument.value || undefined },
  })
  name.value = ''
  await refresh()
}
async function save(m: any) {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/members/${m.id}`, {
      method: 'PATCH',
      body: { role: draft.role, permissions: draft.permissions },
    })
    editing.value = ''
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function remove(m: any) {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/members/${m.id}`, { method: 'DELETE' })
    if (m.id === mine.value?.id) await navigateTo('/')
    else await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
function togglePermissions(m: any) {
  editing.value = editing.value === m.id ? '' : m.id
  open(m)
}
</script>
