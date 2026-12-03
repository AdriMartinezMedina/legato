<template>
  <div>
    <h2>Estadísticas de asistencia</h2>
    <div class="row">
      <label
        >Temporada
        <select v-model="seasonId">
          <option value="">Todas</option>
          <option v-for="s in seasons" :key="s.id" :value="s.id">
            {{ s.title }} ({{ s.startAt }} → {{ s.endAt }})
          </option>
        </select>
      </label>
      <label>Desde<input v-model="from" type="date" :disabled="!!seasonId" /></label>
      <label>Hasta<input v-model="to" type="date" :disabled="!!seasonId" /></label>
    </div>
    <details v-if="isAdmin" class="card">
      <summary>Gestionar temporadas</summary>
      <form class="row" @submit.prevent="addSeason">
        <input v-model="sForm.title" placeholder="Temporada 2026/27" required />
        <input v-model="sForm.startAt" type="date" required />
        <input v-model="sForm.endAt" type="date" required />
        <button class="primary">Añadir</button>
      </form>
      <p v-if="sError" class="error">{{ sError }}</p>
      <ul>
        <li v-for="s in seasons" :key="s.id">
          {{ s.title }} · {{ s.startAt }} → {{ s.endAt }}
          <button class="link" @click="delSeason(s.id)">Eliminar</button>
        </li>
      </ul>
    </details>
    <div v-if="stats" class="grid">
      <div class="card">
        <h3>{{ stats.overall.attendanceRate }}%</h3>
        <p class="muted">Asistencia real</p>
      </div>
      <div class="card">
        <h3>{{ stats.overall.confirmed }} / {{ stats.overall.invited }}</h3>
        <p class="muted">Confirmados</p>
      </div>
      <div class="card">
        <h3>{{ stats.overall.declined }}</h3>
        <p class="muted">Rechazos</p>
      </div>
      <div class="card">
        <h3>{{ stats.overall.pending }}</h3>
        <p class="muted">Sin respuesta</p>
      </div>
    </div>
    <table v-if="stats">
      <thead>
        <tr>
          <th>Músico</th>
          <th>Conv.</th>
          <th>Conf.</th>
          <th>Rech.</th>
          <th>Pres.</th>
          <th>Aus.</th>
          <th>% asist.</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="m in stats.members" :key="m.id">
          <td>{{ m.displayName }}</td>
          <td>{{ m.invited }}</td>
          <td>{{ m.confirmed }}</td>
          <td>{{ m.declined }}</td>
          <td>{{ m.attended }}</td>
          <td>{{ m.absent }}</td>
          <td>{{ m.attendanceRate }}%</td>
        </tr>
      </tbody>
    </table>
    <template v-if="stats?.declineReasons.length">
      <h3>Motivos de ausencia</h3>
      <ul>
        <li v-for="r in stats.declineReasons" :key="r.reason">{{ r.reason }}: {{ r.count }}</li>
      </ul>
    </template>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: any }>()
const id = useRoute().params.id as string
const headers = useRequestHeaders(['cookie'])
const from = ref(''),
  to = ref(''),
  seasonId = ref('')
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const query = computed(() =>
  seasonId.value
    ? { seasonId: seasonId.value }
    : {
        from: from.value ? from.value + 'T00:00:00' : undefined,
        to: to.value ? to.value + 'T23:59:59' : undefined,
      },
)
const { data } = await useFetch<any>(`/api/groups/${id}/attendance`, { headers, query })
const stats = computed(() => data.value?.data)
const { data: sRes, refresh: refreshSeasons } = await useFetch<any>(`/api/groups/${id}/seasons`, {
  headers,
})
const seasons = computed(() => (sRes.value?.data as any[]) ?? [])
const sForm = reactive({ title: '', startAt: '', endAt: '' }),
  sError = ref('')
async function addSeason() {
  sError.value = ''
  try {
    await $fetch(`/api/groups/${id}/seasons`, { method: 'POST', body: { ...sForm } })
    Object.assign(sForm, { title: '', startAt: '', endAt: '' })
    await refreshSeasons()
  } catch (e) {
    sError.value = errorMessage(e)
  }
}
async function delSeason(sid: string) {
  if (!confirm('¿Eliminar la temporada?')) return
  await $fetch(`/api/groups/${id}/seasons/${sid}`, { method: 'DELETE' })
  if (seasonId.value === sid) seasonId.value = ''
  await refreshSeasons()
}
</script>
