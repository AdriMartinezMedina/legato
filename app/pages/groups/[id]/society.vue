<template>
  <div>
    <div class="row">
      <button v-for="t in tabs" :key="t[0]" :class="{ primary: tab === t[0] }" @click="tab = t[0]">
        {{ t[1] }}
      </button>
    </div>
    <p v-if="error" class="error">{{ error }}</p>

    <section v-if="tab === 'members'">
      <div class="row">
        <input v-model="q" placeholder="Buscar nombre, email o NIF" />
        <select v-model="statusFilter">
          <option value="">Todos</option>
          <option value="pending">Pendientes</option>
          <option value="active">Activos</option>
          <option value="inactive">Baja</option>
        </select>
        <label class="row"><input v-model="onlyOverdue" type="checkbox" /> Solo morosos</label>
      </div>
      <table>
        <thead>
          <tr>
            <th>Nombre</th>
            <th>Email</th>
            <th>Cuota</th>
            <th>Estado</th>
            <th>Pago</th>
            <th />
          </tr>
        </thead>
        <tbody>
          <tr v-for="m in shown" :key="m.id">
            <td>{{ m.fullName }}</td>
            <td>{{ m.email }}</td>
            <td>{{ m.feePlanName || '—' }}</td>
            <td>
              <span class="badge">{{ m.status }}</span>
            </td>
            <td :class="m.upToDate ? '' : 'error'">
              {{ m.upToDate ? 'Al corriente' : 'Pendiente' }}
            </td>
            <td>
              <button
                v-if="m.status !== 'active'"
                @click="act(() => patch(m.id, { status: 'active' }))"
              >
                Activar
              </button>
              <button v-else @click="act(() => patch(m.id, { status: 'inactive' }))">Baja</button>
              <button @click="remove(m)">Borrar</button>
            </td>
          </tr>
        </tbody>
      </table>
      <form class="card" @submit.prevent="addMember">
        <h3>Nuevo socio</h3>
        <input v-model="nm.fullName" placeholder="Nombre" required />
        <input v-model="nm.email" type="email" placeholder="Email" required />
        <input v-model="nm.nif" placeholder="NIF" />
        <select v-model="nm.feePlanId">
          <option value="">Sin cuota</option>
          <option v-for="p in plans" :key="p.id" :value="p.id">{{ p.name }}</option>
        </select>
        <input v-model="nm.iban" placeholder="IBAN (opcional)" />
        <button class="primary">Añadir</button>
      </form>
      <form class="card" @submit.prevent="importCsv(false)">
        <h3>Importar CSV</h3>
        <p class="muted">
          Columnas: nombre, email, teléfono, nif, dirección, plan, iban, alta (AAAA-MM-DD).
        </p>
        <textarea v-model="csv" rows="4" />
        <button type="button" @click="importCsv(true)">Comprobar</button>
        <button class="primary">Importar</button>
        <p v-if="importResult">
          {{ importResult.valid }}/{{ importResult.total }} válidas,
          {{ importResult.imported }} importadas.
        </p>
        <ul>
          <li v-for="e in importResult?.errors" :key="e.row" class="error">
            Fila {{ e.row }}: {{ e.error }}
          </li>
        </ul>
      </form>
    </section>

    <section v-if="tab === 'plans'">
      <table>
        <tbody>
          <tr v-for="p in plans" :key="p.id">
            <td>{{ p.name }}</td>
            <td>{{ eur(p.amountCents) }}/{{ unit[p.interval] }}</td>
            <td>{{ p.members }} socios</td>
          </tr>
        </tbody>
      </table>
      <form class="card" @submit.prevent="addPlan">
        <h3>Nueva cuota</h3>
        <input v-model="np.name" placeholder="Nombre" required />
        <input
          v-model.number="np.euros"
          type="number"
          step="0.01"
          min="0.01"
          placeholder="Importe €"
          required
        />
        <select v-model="np.interval">
          <option value="year">Anual</option>
          <option value="quarter">Trimestral</option>
          <option value="month">Mensual</option>
        </select>
        <button class="primary">Crear</button>
      </form>
    </section>

    <section v-if="tab === 'payments'">
      <form class="card row" @submit.prevent="generate">
        <input v-model="gen.period" placeholder="Periodo: 2025, 2025-Q1, 2025-03" required />
        <input v-model="gen.dueDate" type="date" required />
        <button class="primary">Generar cuotas</button>
        <span v-if="genResult" class="muted">{{ genResult }}</span>
      </form>
      <form class="card row" @submit.prevent="makeBatch">
        <input v-model="batchDate" type="date" required />
        <button class="primary">Crear remesa SEPA de cobros pendientes</button>
      </form>
      <h3>Remesas</h3>
      <table>
        <tbody>
          <tr v-for="b in batches" :key="b.id">
            <td>{{ b.collectionDate }}</td>
            <td>{{ b.count }} cobros · {{ eur(b.totalCents) }}</td>
            <td>
              <span class="badge">{{ b.status }}</span>
            </td>
            <td>
              <a :href="`/api/groups/${id}/society/sepa/batches/${b.id}/xml`">XML</a>
              <button
                v-if="b.status !== 'settled'"
                @click="act(() => api(`/sepa/batches/${b.id}/settle`, 'POST', {}))"
              >
                Marcar cobrada
              </button>
            </td>
          </tr>
        </tbody>
      </table>
      <h3>Cobros</h3>
      <table>
        <tbody>
          <tr v-for="p in payments" :key="p.id">
            <td>{{ p.memberName }}</td>
            <td>{{ p.concept }}</td>
            <td>{{ eur(p.amountCents) }}</td>
            <td>{{ p.dueDate }}</td>
            <td>
              <span class="badge">{{ p.status }}</span>
            </td>
            <td v-if="p.status === 'pending' || p.status === 'failed'">
              <button
                @click="
                  act(() =>
                    api(`/payments/${p.id}`, 'PATCH', {
                      status: 'paid',
                      method: p.method === 'sepa' ? 'transfer' : p.method,
                    }),
                  )
                "
              >
                Cobrado
              </button>
            </td>
          </tr>
        </tbody>
      </table>
    </section>

    <section v-if="tab === 'board'">
      <ul>
        <li v-for="b in board" :key="b.id">
          {{ b.role }}: {{ b.name }}
          <button @click="act(() => api(`/board/${b.id}`, 'DELETE'))">Quitar</button>
        </li>
      </ul>
      <form class="card row" @submit.prevent="addBoard">
        <select v-model="nb.memberId">
          <option value="">Persona externa</option>
          <option v-for="m in members" :key="m.id" :value="m.id">{{ m.fullName }}</option>
        </select>
        <input v-if="!nb.memberId" v-model="nb.name" placeholder="Nombre" />
        <input v-model="nb.role" placeholder="Cargo" required />
        <button class="primary">Añadir</button>
      </form>
      <h3>Documentos</h3>
      <ul>
        <li v-for="d in docs" :key="d.id">
          <a :href="`/api/groups/${id}/society/documents/${d.id}`">{{ d.title }}</a>
          <span class="badge">{{ d.visibility }}</span>
          <button @click="act(() => api(`/documents/${d.id}`, 'DELETE'))">Borrar</button>
        </li>
      </ul>
      <form class="card row" @submit.prevent="upload">
        <input ref="file" type="file" required />
        <input v-model="nd.title" placeholder="Título" />
        <select v-model="nd.visibility">
          <option value="admins">Solo admins</option>
          <option value="board">Junta</option>
          <option value="members">Socios</option>
        </select>
        <button class="primary">Subir</button>
      </form>
    </section>

    <section v-if="tab === 'settings'">
      <form class="card" @submit.prevent="saveSettings">
        <h3>Acreedor SEPA</h3>
        <input v-model="st.creditorName" placeholder="Nombre del acreedor" />
        <input v-model="st.creditorIban" placeholder="IBAN del acreedor" />
        <input v-model="st.creditorId" placeholder="Identificador de acreedor (ES..ZZZ...)" />
        <label class="row"
          ><input v-model="st.publicSignup" type="checkbox" /> Permitir altas públicas en
          <code>/s/{{ group.username }}</code></label
        >
        <textarea v-model="st.welcome" rows="3" placeholder="Texto de bienvenida" />
        <button class="primary">Guardar</button>
      </form>
      <form class="card" @submit.prevent="sendMailing">
        <h3>Comunicado a socios</h3>
        <input v-model="mail.subject" placeholder="Asunto" required />
        <textarea v-model="mail.body" rows="4" required />
        <select v-model="mail.status">
          <option value="active">Activos</option>
          <option value="pending">Pendientes</option>
          <option value="inactive">Baja</option>
          <option value="all">Todos</option>
        </select>
        <button class="primary">Enviar</button>
        <span v-if="mailResult" class="muted">{{ mailResult }}</span>
      </form>
    </section>
  </div>
</template>

<script setup lang="ts">
const props = defineProps<{ group: any }>()
const id = useRoute().params.id as string
const base = `/api/groups/${id}/society`
const headers = useRequestHeaders(['cookie'])
const tabs = [
  ['members', 'Socios'],
  ['plans', 'Cuotas'],
  ['payments', 'Cobros y remesas'],
  ['board', 'Junta y documentos'],
  ['settings', 'Ajustes y comunicados'],
]
const tab = ref('members')
const error = ref('')
const unit: Record<string, string> = { year: 'año', quarter: 'trimestre', month: 'mes' }
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })

const load = (path: string) =>
  useFetch<any>(base + path, { headers, default: () => ({ data: [] }) })
const [
  { data: mData, refresh: rMembers },
  { data: pData, refresh: rPlans },
  { data: payData, refresh: rPay },
  { data: bData, refresh: rBatches },
  { data: boardData, refresh: rBoard },
  { data: dData, refresh: rDocs },
  { data: sData, refresh: rSettings },
] = await Promise.all(
  ['/members', '/plans', '/payments', '/sepa/batches', '/board', '/documents', '/settings'].map(
    load,
  ),
)
const members = computed<any[]>(() => mData.value.data),
  plans = computed<any[]>(() => pData.value.data),
  payments = computed<any[]>(() => payData.value.data)
const batches = computed<any[]>(() => bData.value.data),
  board = computed<any[]>(() => boardData.value.data),
  docs = computed<any[]>(() => dData.value.data)
const refreshAll = () => Promise.all([rMembers(), rPlans(), rPay(), rBatches(), rBoard(), rDocs()])

const q = ref(''),
  statusFilter = ref(''),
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

async function api(path: string, method = 'POST', body?: any) {
  return $fetch<any>(base + path, { method: method as any, body })
}
const patch = (sid: string, body: any) => api(`/members/${sid}`, 'PATCH', body)
async function act(fn: () => Promise<any>) {
  error.value = ''
  try {
    await fn()
    await refreshAll()
  } catch (e) {
    error.value = errorMessage(e)
  }
}
const remove = (m: any) => {
  if (confirm(`¿Borrar a ${m.fullName}? Se eliminarán sus cobros e historial.`))
    act(() => api(`/members/${m.id}`, 'DELETE'))
}

const nm = reactive({ fullName: '', email: '', nif: '', feePlanId: '', iban: '' })
const clean = (o: Record<string, any>) =>
  Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== undefined && v !== null))
const addMember = () =>
  act(async () => {
    await api('/members', 'POST', clean(nm))
    Object.assign(nm, { fullName: '', email: '', nif: '', feePlanId: '', iban: '' })
  })

const csv = ref(''),
  importResult = ref<any>(null)
async function importCsv(dryRun: boolean) {
  error.value = ''
  try {
    importResult.value = (
      await api(`/import${dryRun ? '?dryRun=true' : ''}`, 'POST', { csv: csv.value })
    ).data
    await refreshAll()
  } catch (e) {
    error.value = errorMessage(e)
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
    const r = await api('/fees/generate', 'POST', gen)
    genResult.value = `${r.data.created} creados, ${r.data.skipped} ya existían`
  })
const batchDate = ref('')
const makeBatch = () =>
  act(async () => {
    const r = await api('/sepa/batches', 'POST', { collectionDate: batchDate.value })
    genResult.value = `Remesa de ${r.data.count} cobros (${r.data.skipped} sin mandato)`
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

const st = reactive<any>({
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
    const r = await api('/mailings', 'POST', mail)
    mailResult.value = `Enviado a ${r.data.recipients} socios`
    mail.subject = ''
    mail.body = ''
  })
void props
void rSettings
</script>
