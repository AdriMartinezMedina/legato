<template>
  <div class="page">
    <PageHeader title="Inventario" subtitle="Instrumentos, uniformes y material de la agrupación.">
      <template v-if="isAdmin" #actions>
        <button type="button" class="btn btn--primary fab-on-mobile" @click="addOpen = true">
          <AppIcon name="plus" />Añadir material
        </button>
      </template>
    </PageHeader>

    <p v-if="error" class="notice notice--danger" role="alert">
      <AppIcon name="alert" />{{ error }}
    </p>

    <section v-for="c in categories" :key="c.name" class="stack-sm">
      <h2 class="overline">{{ c.name }} · {{ c.items.length }}</h2>
      <ul class="rows">
        <li v-for="i in c.items" :key="i.id" class="item">
          <span class="item__icon"><AppIcon name="box" :size="18" /></span>
          <span class="grow stack-sm" style="gap: 0">
            <span class="title">{{ i.name }}</span>
            <span class="muted">{{
              i.serial ? `Nº de serie ${i.serial}` : 'Sin nº de serie'
            }}</span>
          </span>
          <StatusBadge kind="inventory" :value="i.status" />
          <span v-if="!isAdmin && i.assignedName" class="muted row"
            ><AppIcon name="users" :size="16" />{{ i.assignedName }}</span
          >
          <div v-if="isAdmin" class="field item__assign">
            <label :for="`as-${i.id}`" class="sr-only">Asignar {{ i.name }} a</label>
            <select
              :id="`as-${i.id}`"
              :value="i.assignedTo || ''"
              @change="assign(i, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">Sin asignar</option>
              <option v-for="m in members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
            </select>
          </div>
        </li>
      </ul>
    </section>
    <EmptyState
      v-if="!items?.length"
      icon="box"
      title="Sin material"
      :text="
        isAdmin
          ? 'Registra instrumentos y uniformes y asígnalos a cada músico.'
          : 'La agrupación aún no ha registrado material.'
      "
    />

    <button v-if="isAdmin" type="button" class="fab" @click="addOpen = true">
      <AppIcon name="plus" />Añadir material
    </button>

    <AppDialog v-model:open="addOpen" title="Añadir material" size="narrow" form @submit="create">
      <div class="field">
        <label for="inv-cat">Categoría</label>
        <input
          id="inv-cat"
          v-model="form.category"
          list="inv-cats"
          required
          placeholder="Instrumentos, Uniformes…"
        />
        <datalist id="inv-cats">
          <option v-for="c in categories" :key="c.name" :value="c.name" />
        </datalist>
      </div>
      <div class="field">
        <label for="inv-name">Nombre</label>
        <input id="inv-name" v-model="form.name" required />
      </div>
      <div class="field">
        <label for="inv-serial">Nº de serie <span class="muted">(opcional)</span></label>
        <input id="inv-serial" v-model="form.serial" />
      </div>
      <p v-if="addError" class="notice notice--danger" role="alert">
        <AppIcon name="alert" />{{ addError }}
      </p>
      <template #footer>
        <button type="button" class="btn" @click="addOpen = false">Cancelar</button>
        <button class="btn btn--primary">Añadir</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const headers = useRequestHeaders(['cookie'])
const { data, refresh } = await useFetch<Api<InventoryItem[]>>(`/api/groups/${id}/inventory`, {
  headers,
})
const { data: mem } = await useFetch<Api<GroupMember[]>>(`/api/groups/${id}/members`, { headers })
const items = computed(() => data.value?.data)
const members = computed(() => mem.value?.data)
const categories = computed(() => {
  const map = new Map<string, InventoryItem[]>()
  for (const i of items.value ?? []) {
    if (!map.has(i.category)) map.set(i.category, [])
    map.get(i.category)!.push(i)
  }
  return [...map].map(([name, items]) => ({ name, items }))
})
const form = reactive({ category: '', name: '', serial: '' })
const error = ref(''),
  addError = ref(''),
  addOpen = ref(false)

async function create() {
  addError.value = ''
  try {
    await $fetch(`/api/groups/${id}/inventory`, {
      method: 'POST',
      body: { ...form, serial: form.serial || undefined },
    })
    form.name = form.serial = ''
    addOpen.value = false
    await refresh()
  } catch (e) {
    addError.value = errorMessage(e)
  }
}
async function assign(i: InventoryItem, membershipId: string) {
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

<style scoped>
.item__icon {
  display: inline-grid;
  place-items: center;
  width: 36px;
  height: 36px;
  border-radius: var(--radius-md);
  background: var(--surface-sunken);
  color: var(--ink-muted);
  flex: none;
}
.item__assign {
  width: 220px;
}
@media (max-width: 639px) {
  .item .grow {
    flex-basis: calc(100% - 140px);
  }
  .item__assign {
    width: 100%;
  }
}
</style>
