<template>
  <div>
    <h2>Inventario</h2>
    <form v-if="isAdmin" class="row" @submit.prevent="create">
      <input v-model="form.category" placeholder="Categoría (Instrumentos…)" required />
      <input v-model="form.name" placeholder="Nombre" required />
      <input v-model="form.serial" placeholder="Nº de serie" />
      <button class="primary">Añadir</button>
    </form>
    <p v-if="error" class="error">{{ error }}</p>
    <ul class="list">
      <li v-for="i in items" :key="i.id">
        <span class="grow"
          ><strong>{{ i.name }}</strong>
          <span class="muted">{{ i.category }} {{ i.serial }}</span></span
        >
        <span class="badge">{{ i.status }}</span>
        <span v-if="i.assignedName" class="muted">→ {{ i.assignedName }}</span>
        <select
          v-if="isAdmin"
          :value="i.assignedTo || ''"
          @change="assign(i, ($event.target as HTMLSelectElement).value)"
        >
          <option value="">Sin asignar</option>
          <option v-for="m in members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
        </select>
      </li>
      <li v-if="!items?.length" class="muted">Sin material.</li>
    </ul>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<any>(`/api/groups/${id}/inventory`, { headers })
const { data: mem } = await useFetch<any>(`/api/groups/${id}/members`, { headers })
const items = computed(() => data.value?.data as any[])
const members = computed(() => mem.value?.data as any[])
const form = reactive({ category: '', name: '', serial: '' })
const error = ref('')

async function create() {
  error.value = ''
  try {
    await $fetch(`/api/groups/${id}/inventory`, {
      method: 'POST',
      body: { ...form, serial: form.serial || undefined },
    })
    form.name = form.serial = ''
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
async function assign(i: any, membershipId: string) {
  try {
    await $fetch(`/api/groups/${id}/inventory/${i.id}/assign`, {
      method: 'PUT',
      body: { membershipId: membershipId || null },
    })
    await refresh()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
</script>
