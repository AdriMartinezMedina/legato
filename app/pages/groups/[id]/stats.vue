<template>
  <div class="page">
    <PageHeader title="Estadísticas" subtitle="Asistencia por temporada o por periodo.">
      <template v-if="isAdmin" #actions>
        <button type="button" class="btn" @click="seasonsOpen = true">
          <AppIcon name="calendar" />Temporadas
        </button>
      </template>
    </PageHeader>

    <div class="card filters">
      <div class="field">
        <label for="st-season">Temporada</label>
        <select id="st-season" v-model="seasonId">
          <option value="">Todas</option>
          <option v-for="s in seasons" :key="s.id" :value="s.id">
            {{ s.title }} ({{ fmtDay(s.startAt) }} – {{ fmtDay(s.endAt) }})
          </option>
        </select>
      </div>
      <div class="field">
        <label for="st-from">Desde</label>
        <input id="st-from" v-model="from" type="date" :disabled="!!seasonId" />
      </div>
      <div class="field">
        <label for="st-to">Hasta</label>
        <input id="st-to" v-model="to" type="date" :disabled="!!seasonId" />
      </div>
    </div>

    <template v-if="stats">
      <div class="stats">
        <StatCard :value="`${stats.overall.attendanceRate} %`" label="Asistencia real" />
        <StatCard label="Confirmados"
          >{{ stats.overall.confirmed
          }}<span class="of"> / {{ stats.overall.invited }}</span></StatCard
        >
        <StatCard :value="stats.overall.declined" label="Rechazos" />
        <StatCard :value="stats.overall.pending" label="Sin respuesta" />
      </div>

      <section class="stack-sm">
        <h2 class="section-title">Por músico</h2>
        <div v-if="stats.members.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Músico</th>
                <th class="n"><abbr title="Convocatorias">Conv.</abbr></th>
                <th class="n"><abbr title="Confirmaciones">Conf.</abbr></th>
                <th class="n"><abbr title="Rechazos">Rech.</abbr></th>
                <th class="n"><abbr title="Presente">Pres.</abbr></th>
                <th class="n"><abbr title="Ausente">Aus.</abbr></th>
                <th>Asistencia</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="m in stats.members" :key="m.id">
                <td class="primary-cell">{{ m.displayName }}</td>
                <td class="n" data-label="Convocatorias">{{ m.invited }}</td>
                <td class="n" data-label="Confirmaciones">{{ m.confirmed }}</td>
                <td class="n" data-label="Rechazos">{{ m.declined }}</td>
                <td class="n" data-label="Presente">{{ m.attended }}</td>
                <td class="n" data-label="Ausente">{{ m.absent }}</td>
                <td data-label="Asistencia">
                  <span class="rate">
                    <span class="bar bar--success" aria-hidden="true"
                      ><span :style="{ width: m.attendanceRate + '%' }"
                    /></span>
                    <span class="num">{{ m.attendanceRate }} %</span>
                  </span>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <EmptyState
          v-else
          icon="chart"
          title="Sin datos en este periodo"
          text="Cambia la temporada o las fechas."
        />
      </section>

      <section v-if="stats.declineReasons.length" class="card stack-sm">
        <h2 class="card__title">Motivos de ausencia</h2>
        <ul class="reasons">
          <li v-for="r in stats.declineReasons" :key="r.reason">
            <span class="reasons__label">{{ r.reason }}</span>
            <span class="bar" aria-hidden="true"
              ><span :style="{ width: (r.count / maxReason) * 100 + '%' }"
            /></span>
            <span class="num">{{ r.count }}</span>
          </li>
        </ul>
      </section>
    </template>

    <AppDialog
      v-if="isAdmin"
      v-model:open="seasonsOpen"
      title="Temporadas"
      description="Agrupan los eventos para comparar la asistencia entre temporadas."
    >
      <ul v-if="seasons.length" class="rows">
        <li v-for="s in seasons" :key="s.id">
          <span class="grow stack-sm" style="gap: 0">
            <span class="title">{{ s.title }}</span>
            <span class="muted">{{ fmtDay(s.startAt) }} – {{ fmtDay(s.endAt) }}</span>
          </span>
          <button
            type="button"
            class="btn btn--ghost btn--sm btn--icon"
            :aria-label="`Eliminar ${s.title}`"
            @click="delSeason(s)"
          >
            <AppIcon name="trash" :size="16" />
          </button>
        </li>
      </ul>
      <p v-else class="muted">Todavía no hay temporadas.</p>
      <form class="card card--soft stack" @submit.prevent="addSeason">
        <h3>Nueva temporada</h3>
        <div class="field">
          <label for="s-title">Nombre</label>
          <input id="s-title" v-model="sForm.title" placeholder="Temporada 2026/27" required />
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="s-start">Inicio</label>
            <input id="s-start" v-model="sForm.startAt" type="date" required />
          </div>
          <div class="field">
            <label for="s-end">Fin</label>
            <input id="s-end" v-model="sForm.endAt" type="date" required />
          </div>
        </div>
        <p v-if="sError" class="notice notice--danger" role="alert">
          <AppIcon name="alert" />{{ sError }}
        </p>
        <button class="btn btn--primary"><AppIcon name="plus" />Añadir temporada</button>
      </form>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const headers = useRequestHeaders(['cookie'])
const { ask } = useUi()
const from = ref(''),
  to = ref(''),
  seasonId = ref(''),
  seasonsOpen = ref(false)
const isAdmin = inject<Ref<boolean>>('isAdmin', ref(false))
const query = computed(() =>
  seasonId.value
    ? { seasonId: seasonId.value }
    : {
        from: from.value ? from.value + 'T00:00:00' : undefined,
        to: to.value ? to.value + 'T23:59:59' : undefined,
      },
)
const { data } = await useFetch<Api<AttendanceStats>>(`/api/groups/${id}/attendance`, {
  headers,
  query,
})
const stats = computed(() => data.value?.data)
const maxReason = computed(() =>
  Math.max(1, ...(stats.value?.declineReasons ?? []).map((r) => r.count)),
)
const { data: sRes, refresh: refreshSeasons } = await useFetch<Api<Season[]>>(
  `/api/groups/${id}/seasons`,
  {
    headers,
  },
)
const seasons = computed(() => sRes.value?.data ?? [])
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
async function delSeason(s: Season) {
  const ok = await ask({
    title: `¿Eliminar la temporada «${s.title}»?`,
    message: 'Los eventos y su asistencia no se borran; solo desaparece la temporada del filtro.',
    confirmLabel: 'Eliminar',
    danger: true,
  })
  if (!ok) return
  await $fetch(`/api/groups/${id}/seasons/${s.id}`, { method: 'DELETE' })
  if (seasonId.value === s.id) seasonId.value = ''
  await refreshSeasons()
}
</script>

<style scoped>
.filters {
  display: grid;
  gap: var(--space-4);
}
@media (min-width: 640px) {
  .filters {
    grid-template-columns: 2fr 1fr 1fr;
  }
}
.of {
  font-size: 20px;
  color: var(--ink-muted);
}
.rate {
  display: inline-grid;
  grid-template-columns: 100px auto;
  gap: var(--space-2);
  align-items: center;
}
.reasons {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-3);
}
.reasons li {
  display: grid;
  grid-template-columns: minmax(0, 1fr) minmax(80px, 2fr) 32px;
  gap: var(--space-3);
  align-items: center;
}
.reasons .num {
  text-align: right;
}
.reasons__label {
  overflow-wrap: anywhere;
}
abbr {
  text-decoration: none;
}
</style>
