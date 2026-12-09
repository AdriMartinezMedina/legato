<template>
  <div class="page">
    <PageHeader title="Sociedad" subtitle="Socios, cuotas, remesas SEPA, junta y documentos.">
      <template v-if="tab === 'members'" #actions>
        <button type="button" class="btn" @click="importOpen = true">
          <AppIcon name="upload" />Importar CSV
        </button>
        <button type="button" class="btn btn--primary" @click="memberOpen = true">
          <AppIcon name="user_plus" />Nuevo socio
        </button>
      </template>
    </PageHeader>

    <div class="tabs" role="tablist" aria-label="Secciones de la sociedad">
      <button
        v-for="t in tabs"
        :id="`stab-${t[0]}`"
        :key="t[0]"
        type="button"
        role="tab"
        :aria-selected="tab === t[0]"
        :aria-controls="`spanel-${t[0]}`"
        :tabindex="tab === t[0] ? 0 : -1"
        @click="tab = t[0]"
      >
        {{ t[1] }}
      </button>
    </div>
    <p v-if="error" class="notice notice--danger" role="alert">
      <AppIcon name="alert" />{{ error }}
    </p>

    <!-- Socios -->
    <section
      v-if="tab === 'members'"
      id="spanel-members"
      role="tabpanel"
      aria-labelledby="stab-members"
      class="stack"
    >
      <div class="stats">
        <StatCard :value="count('active')" label="Activos" />
        <StatCard :value="count('pending')" label="Pendientes de alta" />
        <StatCard :value="overdue" label="Con cuotas vencidas" />
      </div>
      <div class="filters">
        <label class="search">
          <span class="sr-only">Buscar socio</span>
          <AppIcon name="search" :size="18" />
          <input v-model="q" class="input" placeholder="Buscar nombre, email o NIF" />
        </label>
        <div class="seg" role="group" aria-label="Estado">
          <button
            v-for="f in STATUS_FILTERS"
            :key="f[0]"
            type="button"
            :aria-pressed="statusFilter === f[0]"
            @click="statusFilter = f[0]"
          >
            {{ f[1] }}
          </button>
        </div>
        <label class="check"><input v-model="onlyOverdue" type="checkbox" /> Solo morosos</label>
      </div>
      <div v-if="shown.length" class="table-wrap">
        <table class="rtable">
          <thead>
            <tr>
              <th>Nombre</th>
              <th>Email</th>
              <th>Cuota</th>
              <th>Estado</th>
              <th>Pago</th>
              <th><span class="sr-only">Acciones</span></th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="m in shown" :key="m.id">
              <td class="primary-cell">{{ m.fullName }}</td>
              <td data-label="Email" class="cell-wrap">
                {{ m.email }}
                <span
                  v-if="m.emailOptOut"
                  class="badge"
                  title="Se dio de baja de los comunicados por email"
                  >Sin comunicados</span
                >
              </td>
              <td data-label="Cuota">{{ m.feePlanName || '—' }}</td>
              <td data-label="Estado"><StatusBadge kind="societyMember" :value="m.status" /></td>
              <td data-label="Pago">
                <span :class="['badge', m.upToDate ? 'badge--success' : 'badge--danger']">{{
                  m.upToDate ? 'Al corriente' : 'Pendiente'
                }}</span>
              </td>
              <td class="actions-cell" data-label="">
                <button
                  v-if="m.status !== 'active'"
                  type="button"
                  class="btn btn--sm"
                  @click="act(() => patch(m.id, { status: 'active' }))"
                >
                  Activar
                </button>
                <button
                  v-else
                  type="button"
                  class="btn btn--sm"
                  @click="act(() => patch(m.id, { status: 'inactive' }))"
                >
                  Baja
                </button>
                <button
                  type="button"
                  class="btn btn--ghost btn--sm btn--icon"
                  :aria-label="`Borrar a ${m.fullName}`"
                  @click="remove(m)"
                >
                  <AppIcon name="trash" :size="16" />
                </button>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState
        v-else
        icon="users"
        :title="members.length ? 'Ningún socio coincide con el filtro' : 'Todavía no hay socios'"
        :text="
          members.length
            ? 'Prueba con otra búsqueda o quita los filtros.'
            : 'Añádelos uno a uno, impórtalos desde un CSV o activa el alta pública en Ajustes.'
        "
      />
    </section>

    <!-- Cuotas -->
    <section
      v-if="tab === 'plans'"
      id="spanel-plans"
      role="tabpanel"
      aria-labelledby="stab-plans"
      class="two-col"
    >
      <div v-if="plans.length" class="table-wrap">
        <table class="rtable">
          <thead>
            <tr>
              <th>Cuota</th>
              <th class="n">Importe</th>
              <th class="n">Socios</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="p in plans" :key="p.id">
              <td class="primary-cell">{{ p.name }}</td>
              <td class="n" data-label="Importe">
                {{ eur(p.amountCents) }}/{{ INTERVAL_UNIT[p.interval] }}
              </td>
              <td class="n" data-label="Socios">{{ p.members }}</td>
            </tr>
          </tbody>
        </table>
      </div>
      <EmptyState v-else icon="tag" title="Sin cuotas" text="Crea la primera cuota de socio." />
      <form class="card stack" @submit.prevent="addPlan">
        <h2 class="card__title">Nueva cuota</h2>
        <div class="field">
          <label for="np-name">Nombre</label>
          <input id="np-name" v-model="np.name" required placeholder="Socio anual" />
        </div>
        <div class="form-grid">
          <div class="field">
            <label for="np-amount">Importe (€)</label>
            <input
              id="np-amount"
              v-model.number="np.euros"
              type="number"
              step="0.01"
              min="0.01"
              inputmode="decimal"
              required
            />
          </div>
          <div class="field">
            <label for="np-int">Periodicidad</label>
            <select id="np-int" v-model="np.interval">
              <option value="year">Anual</option>
              <option value="quarter">Trimestral</option>
              <option value="month">Mensual</option>
            </select>
          </div>
        </div>
        <button class="btn btn--primary">Crear cuota</button>
      </form>
    </section>

    <!-- Cobros y remesas -->
    <section
      v-if="tab === 'payments'"
      id="spanel-payments"
      role="tabpanel"
      aria-labelledby="stab-payments"
      class="stack-lg"
    >
      <div class="grid-2">
        <form class="card stack" @submit.prevent="generate">
          <h2 class="card__title">Generar cuotas</h2>
          <div class="form-grid">
            <div class="field">
              <label for="gen-period">Periodo</label>
              <input
                id="gen-period"
                v-model="gen.period"
                required
                aria-describedby="gen-period-hint"
              />
              <span id="gen-period-hint" class="hint">2025, 2025-Q1 o 2025-03</span>
            </div>
            <div class="field">
              <label for="gen-due">Vencimiento</label>
              <input id="gen-due" v-model="gen.dueDate" type="date" required />
            </div>
          </div>
          <button class="btn btn--primary">Generar cuotas</button>
        </form>
        <form class="card stack" @submit.prevent="makeBatch">
          <h2 class="card__title">Remesa SEPA</h2>
          <p class="muted">Agrupa los cobros pendientes con mandato en un fichero para el banco.</p>
          <div class="field">
            <label for="batch-date">Fecha de cobro</label>
            <input id="batch-date" v-model="batchDate" type="date" required />
          </div>
          <button class="btn btn--primary">Crear remesa de cobros pendientes</button>
        </form>
      </div>
      <p v-if="genResult" class="notice notice--success" role="status">
        <AppIcon name="check" />{{ genResult }}
      </p>

      <div class="stack-sm">
        <h2 class="section-title">Remesas</h2>
        <div v-if="batches.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Fecha de cobro</th>
                <th class="n">Cobros</th>
                <th class="n">Total</th>
                <th>Estado</th>
                <th><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="bt in batches" :key="bt.id">
                <td class="primary-cell">{{ fmtDay(bt.collectionDate) }}</td>
                <td class="n" data-label="Cobros">{{ bt.count }}</td>
                <td class="n" data-label="Total">{{ eur(bt.totalCents) }}</td>
                <td data-label="Estado"><StatusBadge kind="batch" :value="bt.status" /></td>
                <td class="actions-cell" data-label="">
                  <a
                    class="btn btn--ghost btn--sm"
                    :href="`/api/groups/${id}/society/sepa/batches/${bt.id}/xml`"
                    ><AppIcon name="download" :size="16" />XML</a
                  >
                  <button
                    v-if="bt.status !== 'settled'"
                    type="button"
                    class="btn btn--sm"
                    @click="act(() => api(`/sepa/batches/${bt.id}/settle`, 'POST', {}))"
                  >
                    Marcar cobrada
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="muted">Todavía no hay remesas.</p>
      </div>

      <div class="stack-sm">
        <h2 class="section-title">Cobros</h2>
        <div v-if="payments.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Socio</th>
                <th>Concepto</th>
                <th class="n">Importe</th>
                <th>Vencimiento</th>
                <th>Estado</th>
                <th><span class="sr-only">Acciones</span></th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in payments" :key="p.id">
                <td class="primary-cell">{{ p.memberName }}</td>
                <td data-label="Concepto">{{ p.concept }}</td>
                <td class="n" data-label="Importe">{{ eur(p.amountCents) }}</td>
                <td data-label="Vencimiento">{{ fmtDay(p.dueDate) }}</td>
                <td data-label="Estado"><StatusBadge kind="societyPayment" :value="p.status" /></td>
                <td class="actions-cell" data-label="">
                  <button
                    v-if="p.status === 'pending' || p.status === 'failed'"
                    type="button"
                    class="btn btn--sm"
                    @click="
                      act(() =>
                        api(`/payments/${p.id}`, 'PATCH', {
                          status: 'paid',
                          method: p.method === 'sepa' ? 'transfer' : p.method,
                        }),
                      )
                    "
                  >
                    <AppIcon name="check" :size="16" />Cobrado
                  </button>
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="muted">Sin cobros. Genera las cuotas de un periodo para empezar.</p>
      </div>
    </section>

    <!-- Junta y documentos -->
    <section
      v-if="tab === 'board'"
      id="spanel-board"
      role="tabpanel"
      aria-labelledby="stab-board"
      class="grid-2"
    >
      <div class="card stack">
        <h2 class="card__title">Junta directiva</h2>
        <ul v-if="board.length" class="rows">
          <li v-for="bm in board" :key="bm.id">
            <span class="avatar avatar--sm" style="background: var(--ink-muted)">{{
              initials(bm.name)
            }}</span>
            <span class="grow stack-sm" style="gap: 0">
              <span class="title">{{ bm.name }}</span>
              <span class="muted">{{ bm.role }}</span>
            </span>
            <button
              type="button"
              class="btn btn--ghost btn--sm"
              @click="act(() => api(`/board/${bm.id}`, 'DELETE'))"
            >
              Quitar
            </button>
          </li>
        </ul>
        <p v-else class="muted">Todavía no hay cargos.</p>
        <form class="stack" @submit.prevent="addBoard">
          <div class="field">
            <label for="nb-member">Persona</label>
            <select id="nb-member" v-model="nb.memberId">
              <option value="">Persona externa</option>
              <option v-for="m in members" :key="m.id" :value="m.id">{{ m.fullName }}</option>
            </select>
          </div>
          <div class="form-grid">
            <div v-if="!nb.memberId" class="field">
              <label for="nb-name">Nombre</label>
              <input id="nb-name" v-model="nb.name" />
            </div>
            <div class="field">
              <label for="nb-role">Cargo</label>
              <input id="nb-role" v-model="nb.role" required placeholder="Presidente" />
            </div>
          </div>
          <button class="btn"><AppIcon name="plus" />Añadir cargo</button>
        </form>
      </div>

      <div class="card stack">
        <h2 class="card__title">Documentos</h2>
        <ul v-if="docs.length" class="rows">
          <li v-for="d in docs" :key="d.id">
            <AppIcon name="file" />
            <a class="grow" :href="`/api/groups/${id}/society/documents/${d.id}`">{{ d.title }}</a>
            <StatusBadge kind="docVisibility" :value="d.visibility" />
            <button
              type="button"
              class="btn btn--ghost btn--sm btn--icon"
              :aria-label="`Borrar ${d.title}`"
              @click="removeDoc(d)"
            >
              <AppIcon name="trash" :size="16" />
            </button>
          </li>
        </ul>
        <p v-else class="muted">Sin documentos.</p>
        <form class="stack" @submit.prevent="upload">
          <div class="field">
            <label for="nd-file">Archivo</label>
            <input id="nd-file" ref="file" type="file" required />
          </div>
          <div class="form-grid">
            <div class="field">
              <label for="nd-title">Título <span class="muted">(opcional)</span></label>
              <input id="nd-title" v-model="nd.title" />
            </div>
            <div class="field">
              <label for="nd-vis">Quién lo ve</label>
              <select id="nd-vis" v-model="nd.visibility">
                <option value="admins">Solo administración</option>
                <option value="board">Junta</option>
                <option value="members">Socios</option>
              </select>
            </div>
          </div>
          <button class="btn"><AppIcon name="upload" />Subir documento</button>
        </form>
      </div>
    </section>

    <!-- Ajustes y comunicados -->
    <section
      v-if="tab === 'settings'"
      id="spanel-settings"
      role="tabpanel"
      aria-labelledby="stab-settings"
      class="grid-2"
    >
      <form class="card stack" @submit.prevent="saveSettings">
        <h2 class="card__title">Acreedor SEPA y alta pública</h2>
        <div class="field">
          <label for="st-name">Nombre del acreedor</label>
          <input id="st-name" v-model="st.creditorName" />
        </div>
        <div class="field">
          <label for="st-iban">IBAN del acreedor</label>
          <input id="st-iban" v-model="st.creditorIban" />
        </div>
        <div class="field">
          <label for="st-id">Identificador de acreedor</label>
          <input id="st-id" v-model="st.creditorId" placeholder="ES00ZZZ00000000" />
        </div>
        <label class="check">
          <input v-model="st.publicSignup" type="checkbox" />
          <span
            >Permitir altas públicas en <code>/s/{{ group.username }}</code></span
          >
        </label>
        <div class="field">
          <label for="st-welcome">Texto de bienvenida</label>
          <textarea id="st-welcome" v-model="st.welcome" rows="3" />
        </div>
        <button class="btn btn--primary">Guardar</button>
      </form>
      <form class="card stack" @submit.prevent="sendMailing">
        <h2 class="card__title">Comunicado a socios</h2>
        <div class="field">
          <label for="ml-subject">Asunto</label>
          <input id="ml-subject" v-model="mail.subject" required />
        </div>
        <div class="field">
          <label for="ml-body">Mensaje</label>
          <textarea id="ml-body" v-model="mail.body" rows="5" required />
        </div>
        <div class="field">
          <label for="ml-to">Destinatarios</label>
          <select id="ml-to" v-model="mail.status">
            <option value="active">Socios activos</option>
            <option value="pending">Pendientes</option>
            <option value="inactive">De baja</option>
            <option value="all">Todos</option>
          </select>
        </div>
        <button class="btn btn--primary"><AppIcon name="send" />Enviar</button>
        <p v-if="mailResult" class="notice notice--success" role="status">
          <AppIcon name="check" />{{ mailResult }}
        </p>
      </form>
    </section>

    <AppDialog v-model:open="memberOpen" title="Nuevo socio" form @submit="addMember">
      <div class="form-grid">
        <div class="field span-2">
          <label for="nm-name">Nombre</label>
          <input id="nm-name" v-model="nm.fullName" required />
        </div>
        <div class="field">
          <label for="nm-email">Email</label>
          <input id="nm-email" v-model="nm.email" type="email" required />
        </div>
        <div class="field">
          <label for="nm-nif">NIF <span class="muted">(opcional)</span></label>
          <input id="nm-nif" v-model="nm.nif" />
        </div>
        <div class="field">
          <label for="nm-plan">Cuota</label>
          <select id="nm-plan" v-model="nm.feePlanId">
            <option value="">Sin cuota</option>
            <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }}</option>
          </select>
        </div>
        <div class="field">
          <label for="nm-iban">IBAN <span class="muted">(opcional)</span></label>
          <input id="nm-iban" v-model="nm.iban" />
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="memberOpen = false">Cancelar</button>
        <button class="btn btn--primary">Añadir socio</button>
      </template>
    </AppDialog>

    <AppDialog
      v-model:open="importOpen"
      title="Importar socios desde CSV"
      description="Columnas: nombre, email, teléfono, nif, dirección, plan, iban, alta (AAAA-MM-DD)."
      size="wide"
      form
      @submit="importCsv(false)"
    >
      <div class="field">
        <label for="csv">Contenido del CSV</label>
        <textarea id="csv" v-model="csv" rows="8" class="mono" />
      </div>
      <div v-if="importResult" class="notice" role="status">
        <AppIcon name="info" />
        <div class="stack-sm">
          <span
            >{{ importResult.valid }} de {{ importResult.total }} filas válidas ·
            {{ importResult.imported }} importadas.</span
          >
          <ul v-if="importResult.errors?.length" class="errors">
            <li v-for="e in importResult.errors" :key="e.row" class="text-danger">
              Fila {{ e.row }}: {{ e.error }}
            </li>
          </ul>
        </div>
      </div>
      <template #footer>
        <button type="button" class="btn" @click="importCsv(true)">Comprobar</button>
        <button class="btn btn--primary">Importar</button>
      </template>
    </AppDialog>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail }>()
const id = useRoute().params.id as string
const base = `/api/groups/${id}/society`
const headers = useRequestHeaders(['cookie'])
const { ask } = useUi()
const tabs = [
  ['members', 'Socios'],
  ['plans', 'Cuotas'],
  ['payments', 'Cobros y remesas'],
  ['board', 'Junta y documentos'],
  ['settings', 'Ajustes y comunicados'],
] as const
const STATUS_FILTERS = [
  ['', 'Todos'],
  ['active', 'Activos'],
  ['pending', 'Pendientes'],
  ['inactive', 'Baja'],
] as const
const tab = ref<string>('members')
const error = ref('')
const memberOpen = ref(false),
  importOpen = ref(false)

const load = <T,>(path: string, empty: T) =>
  useFetch<Api<T>>(base + path, { headers, default: () => ({ data: empty }) })
const [
  { data: mData, refresh: rMembers },
  { data: pData, refresh: rPlans },
  { data: payData, refresh: rPay },
  { data: bData, refresh: rBatches },
  { data: boardData, refresh: rBoard },
  { data: dData, refresh: rDocs },
  { data: sData, refresh: rSettings },
] = await Promise.all([
  load<Socio[]>('/members', []),
  load<FeePlan[]>('/plans', []),
  load<SocietyPayment[]>('/payments', []),
  load<SepaBatch[]>('/sepa/batches', []),
  load<BoardMember[]>('/board', []),
  load<SocietyDocument[]>('/documents', []),
  load<Partial<SocietySettings>>('/settings', {}),
])
const members = computed(() => mData.value.data),
  plans = computed(() => pData.value.data),
  payments = computed(() => payData.value.data)
const batches = computed(() => bData.value.data),
  board = computed(() => boardData.value.data),
  docs = computed(() => dData.value.data)
const refreshAll = () => Promise.all([rMembers(), rPlans(), rPay(), rBatches(), rBoard(), rDocs()])
const count = (s: string) => members.value.filter((m) => m.status === s).length
const overdue = computed(() => members.value.filter((m) => !m.upToDate).length)

const q = ref(''),
  statusFilter = ref<string>(''),
  onlyOverdue = ref(false)
const shown = computed(() =>
  members.value.filter(
    (m) =>
      (!statusFilter.value || m.status === statusFilter.value) &&
      (!onlyOverdue.value || !m.upToDate) &&
      (!q.value ||
        `${m.fullName} ${m.email} ${m.nif ?? ''}`.toLowerCase().includes(q.value.toLowerCase())),
  ),
)

async function api<T = unknown>(
  path: string,
  method: 'POST' | 'PATCH' | 'PUT' | 'DELETE' = 'POST',
  body?: Record<string, unknown>,
) {
  return $fetch<Api<T>>(base + path, { method, body })
}
const patch = (sid: string, body: Record<string, unknown>) => api(`/members/${sid}`, 'PATCH', body)
async function act(fn: () => Promise<unknown>) {
  error.value = ''
  try {
    await fn()
    await refreshAll()
    return true
  } catch (e) {
    error.value = errorMessage(e)
    return false
  }
}
async function remove(m: Socio) {
  const ok = await ask({
    title: `¿Borrar a ${m.fullName}?`,
    message: 'Se eliminarán sus cobros e historial. No se puede deshacer.',
    confirmLabel: 'Borrar socio',
    danger: true,
  })
  if (ok) act(() => api(`/members/${m.id}`, 'DELETE'))
}
async function removeDoc(d: SocietyDocument) {
  const ok = await ask({
    title: `¿Borrar «${d.title}»?`,
    confirmLabel: 'Borrar',
    danger: true,
  })
  if (ok) act(() => api(`/documents/${d.id}`, 'DELETE'))
}

const nm = reactive({ fullName: '', email: '', nif: '', feePlanId: '', iban: '' })
const clean = (o: Record<string, unknown>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null))
async function addMember() {
  const ok = await act(async () => {
    await api('/members', 'POST', clean(nm))
    Object.assign(nm, { fullName: '', email: '', nif: '', feePlanId: '', iban: '' })
  })
  if (ok) memberOpen.value = false
}

const csv = ref(''),
  importResult = ref<{
    valid: number
    total: number
    imported: number
    errors?: { row: number | string; error: string }[]
  } | null>(null)
async function importCsv(dryRun: boolean) {
  error.value = ''
  try {
    importResult.value = (
      await api<NonNullable<typeof importResult.value>>(
        `/import${dryRun ? '?dryRun=true' : ''}`,
        'POST',
        { csv: csv.value },
      )
    ).data
    await refreshAll()
  } catch (e) {
    importResult.value = {
      valid: 0,
      total: 0,
      imported: 0,
      errors: [{ row: '—', error: errorMessage(e) }],
    }
  }
}

const np = reactive({ name: '', euros: 60, interval: 'year' })
const addPlan = () =>
  act(() =>
    api('/plans', 'POST', {
      name: np.name,
      amountCents: Math.round(np.euros * 100),
      interval: np.interval,
    }),
  )

const gen = reactive({ period: String(new Date().getFullYear()), dueDate: '' }),
  genResult = ref('')
const generate = () =>
  act(async () => {
    const r = await api<{ created: number; skipped: number }>('/fees/generate', 'POST', gen)
    genResult.value = `${r.data.created} cuotas creadas, ${r.data.skipped} ya existían.`
  })
const batchDate = ref('')
const makeBatch = () =>
  act(async () => {
    const r = await api<{ count: number; skipped: number }>('/sepa/batches', 'POST', {
      collectionDate: batchDate.value,
    })
    genResult.value = `Remesa de ${r.data.count} cobros creada (${r.data.skipped} sin mandato).`
  })

const nb = reactive({ memberId: '', name: '', role: '' })
const addBoard = () =>
  act(async () => {
    await api('/board', 'POST', clean(nb))
    Object.assign(nb, { memberId: '', name: '', role: '' })
  })
const file = ref<HTMLInputElement>(),
  nd = reactive({ title: '', visibility: 'admins' })
const upload = () =>
  act(async () => {
    const f = file.value?.files?.[0]
    if (!f) return
    const fd = new FormData()
    fd.set('file', f)
    fd.set('visibility', nd.visibility)
    if (nd.title) fd.set('title', nd.title)
    await $fetch(`${base}/documents`, { method: 'POST', body: fd })
    nd.title = ''
    if (file.value) file.value.value = ''
  })

const st = reactive<SocietySettings>({
  creditorName: '',
  creditorIban: '',
  creditorId: '',
  publicSignup: false,
  welcome: '',
  ...sData.value.data,
})
const saveSettings = () =>
  act(() => api('/settings', 'PUT', clean({ ...st, publicSignup: !!st.publicSignup })))
const mail = reactive({ subject: '', body: '', status: 'active' }),
  mailResult = ref('')
const sendMailing = () =>
  act(async () => {
    const r = await api<{ recipients: number }>('/mailings', 'POST', mail)
    mailResult.value = `Enviado a ${r.data.recipients} socios.`
    mail.subject = ''
    mail.body = ''
  })
void props
void rSettings
</script>

<style scoped>
.filters {
  display: flex;
  gap: var(--space-3);
  flex-wrap: wrap;
  align-items: center;
}
.filters .check {
  min-height: 44px;
  padding: 0;
  align-items: center;
}
.cell-wrap {
  overflow-wrap: anywhere;
}
.two-col {
  display: grid;
  gap: var(--space-5);
  align-items: start;
}
@media (min-width: 900px) {
  .two-col {
    grid-template-columns: minmax(0, 3fr) minmax(0, 2fr);
  }
}
.mono {
  font-family: ui-monospace, 'Cascadia Mono', Menlo, monospace;
  font-size: 14px;
}
.errors {
  margin: 0;
  padding-left: 1.2rem;
}
@media (max-width: 639px) {
  .filters .seg {
    display: flex;
    width: 100%;
    overflow-x: auto;
  }
  .filters .seg button {
    flex: 1;
    padding: 0 var(--space-2);
  }
}
</style>
