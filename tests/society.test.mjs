import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({
    port: 3930,
    name: 'society',
    env: { LEGATO_REGISTER_LIMIT: '1000', LEGATO_JOIN_LIMIT: '6', LEGATO_SCHEDULER: 'off' },
  })
})
after(() => s?.stop())

const IBAN1 = 'ES9121000418450200051332'
const IBAN2 = 'DE89370400440532013000'
const future = (days = 10) => new Date(Date.now() + days * 864e5).toISOString().slice(0, 10)
const past = (days = 10) => new Date(Date.now() - days * 864e5).toISOString().slice(0, 10)

async function setup(name = 'Sociedad') {
  const owner = await s.user('Own')
  const g = await s.group(owner, name)
  const base = `/api/groups/${g.id}/society`
  const call = (path, opts = {}) => s.api(base + path, { cookie: owner.cookie, ...opts })
  return { owner, g, base, call }
}
const plan = async (call, body = { name: 'Anual', amountCents: 6000, interval: 'year' }) =>
  (await call('/plans', { method: 'POST', body })).json.data.id
const socio = async (call, body) => {
  const r = await call('/members', {
    method: 'POST',
    body: { fullName: 'Ana Gil', email: `a${Math.random().toString(36).slice(2)}@x.es`, ...body },
  })
  assert.equal(r.status, 201, JSON.stringify(r.json))
  return r.json.data
}
const text = async (user, path) => {
  const r = await fetch(s.base + path, { headers: { cookie: user.cookie } })
  assert.equal(r.status, 200)
  return r.text()
}
const configure = (call) =>
  call('/settings', {
    method: 'PUT',
    body: {
      creditorName: 'Banda Ñ',
      creditorIban: IBAN1,
      creditorId: 'ES12ZZZ12345678',
      publicSignup: true,
      welcome: 'Hola',
    },
  })

test('permisos: miembro raso 403, admin parcial necesita Society, sin sesión 401', async () => {
  const { owner, g, base } = await setup()
  const rando = await s.user('Mus')
  const m = await g.join(rando)
  assert.equal((await s.api(base + '/members', { cookie: rando.cookie })).status, 403)
  assert.equal((await s.api(base + '/members')).status, 401)
  assert.equal(
    (await s.api(`${base}/members`, { cookie: (await s.user('Out')).cookie })).status,
    403,
  )
  const promote = (permissions) =>
    s.api(`/api/groups/${g.id}/members/${m.id}`, {
      method: 'PATCH',
      cookie: owner.cookie,
      body: { role: 'admin', permissions },
    })
  assert.equal((await promote(['Events'])).status, 200)
  assert.equal((await s.api(base + '/members', { cookie: rando.cookie })).status, 403)
  assert.equal((await promote(['Society'])).status, 200)
  assert.equal((await s.api(base + '/members', { cookie: rando.cookie })).status, 200)
})

test('socios: alta, duplicados, validación y campos personalizados', async () => {
  const { call } = await setup()
  const pid = await plan(call)
  const f = (
    await call('/fields', {
      method: 'POST',
      body: { label: 'Instrumento', type: 'select', options: ['Trompeta', 'Bombo'] },
    })
  ).json.data.id
  const a = await socio(call, {
    fullName: 'Ana',
    email: 'ana@x.es',
    nif: '1A',
    feePlanId: pid,
    custom: { [f]: 'Bombo' },
    iban: IBAN1,
  })
  assert.equal(a.status, 'active')
  assert.equal(a.custom[f], 'Bombo')
  assert.equal(a.mandate.iban, 'ES91••••1332')
  assert.ok(!JSON.stringify(a).includes(IBAN1))
  assert.equal(
    (await call('/members', { method: 'POST', body: { fullName: 'Otra', email: 'ANA@x.es' } }))
      .status,
    409,
  )
  assert.equal(
    (
      await call('/members', {
        method: 'POST',
        body: { fullName: 'Otra', email: 'o@x.es', nif: '1a' },
      })
    ).status,
    409,
  )
  assert.equal(
    (await call('/members', { method: 'POST', body: { fullName: 'X', email: 'x@x.es' } })).status,
    400,
  )
  assert.equal(
    (
      await call('/members', {
        method: 'POST',
        body: { fullName: 'Xx', email: 'x@x.es', iban: 'ES0000' },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await call('/members', {
        method: 'POST',
        body: { fullName: 'Xx', email: 'x@x.es', custom: { [f]: 'Tuba' } },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await call('/members', {
        method: 'POST',
        body: { fullName: 'Xx', email: 'x@x.es', custom: { nope: 'a' } },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await call('/members', {
        method: 'POST',
        body: { fullName: 'Xx', email: 'x@x.es', feePlanId: 'otro' },
      })
    ).status,
    400,
  )
  assert.equal(
    (await call('/fields', { method: 'POST', body: { label: 'S', type: 'select' } })).status,
    400,
  )
})

test('estado e historial; al corriente según cobros vencidos; filtros', async () => {
  const { call } = await setup()
  const pid = await plan(call)
  const a = await socio(call, { fullName: 'Ana', feePlanId: pid })
  const b = await socio(call, { fullName: 'Beto', feePlanId: pid })
  await call('/payments', {
    method: 'POST',
    body: {
      memberId: b.id,
      concept: 'Cuota',
      amountCents: 1000,
      dueDate: past(),
      method: 'transfer',
    },
  })
  assert.equal((await call(`/members/${a.id}`)).json.data.upToDate, true)
  assert.equal((await call(`/members/${b.id}`)).json.data.upToDate, false)
  assert.deepEqual(
    (await call('/members?upToDate=false')).json.data.map((x) => x.id),
    [b.id],
  )
  assert.deepEqual(
    (await call('/members?q=ana')).json.data.map((x) => x.id),
    [a.id],
  )
  const pay = (await call(`/members/${b.id}`)).json.data.payments[0]
  await call(`/payments/${pay.id}`, { method: 'PATCH', body: { status: 'paid' } })
  assert.equal((await call(`/members/${b.id}`)).json.data.upToDate, true)
  await call(`/members/${b.id}`, { method: 'PATCH', body: { status: 'inactive' } })
  const d = (await call(`/members/${b.id}`)).json.data
  assert.equal(d.status, 'inactive')
  assert.ok(d.leftAt)
  assert.ok(d.history.some((h) => h.action === 'estado'))
  assert.equal((await call('/members?status=inactive')).json.data.length, 1)
  assert.equal((await call(`/members/${a.id}`, { method: 'DELETE' })).status, 204)
  assert.equal((await call(`/members/${a.id}`)).status, 404)
})

test('aislamiento multi-tenant', async () => {
  const A = await setup('Grupo A'),
    B = await setup('Grupo B')
  const a = await socio(A.call, { fullName: 'Ana' })
  assert.equal((await B.call(`/members/${a.id}`)).status, 404)
  assert.equal(
    (await B.call(`/members/${a.id}`, { method: 'PATCH', body: { status: 'inactive' } })).status,
    404,
  )
  assert.equal((await B.call(`/members/${a.id}`, { method: 'DELETE' })).status, 404)
  assert.equal((await s.api(`${A.base}/members`, { cookie: B.owner.cookie })).status, 403)
  const pid = await plan(A.call)
  assert.equal(
    (
      await B.call('/members', {
        method: 'POST',
        body: { fullName: 'Bb', email: 'b@x.es', feePlanId: pid },
      })
    ).status,
    400,
  )
  assert.equal(
    (await B.call(`/plans/${pid}`, { method: 'PATCH', body: { name: 'Hack' } })).status,
    404,
  )
})

test('importación CSV: dryRun, errores, duplicados y alta real', async () => {
  const { call } = await setup()
  await plan(call)
  await socio(call, { fullName: 'Existente', email: 'ex@x.es' })
  const csv = `Nombre;Email;Teléfono;NIF;Plan;IBAN;Alta\nLuis;luis@x.es;600;9Z;Anual;${IBAN2};2020-01-05\nMaría;maria@x.es;;;;;`
  const dry = await call('/import?dryRun=true', { method: 'POST', body: { csv } })
  assert.equal(dry.json.data.valid, 2)
  assert.equal((await call('/members')).json.data.length, 1)
  const bad = await call('/import', {
    method: 'POST',
    body: {
      csv: `nombre,email,plan\nA B,ex@x.es,\nC D,c@x.es,Inventado\nE F,no-email,\nG H,g@x.es,\nI J,g@x.es,`,
    },
  })
  assert.deepEqual(
    bad.json.data.errors.map((e) => e.row),
    [2, 3, 4, 6],
  )
  assert.equal(bad.json.data.imported, 0)
  assert.equal((await call('/members')).json.data.length, 1)
  const ok = await call('/import', { method: 'POST', body: { csv } })
  assert.equal(ok.json.data.imported, 2)
  const list = (await call('/members')).json.data
  const luis = list.find((x) => x.fullName === 'Luis')
  assert.equal(luis.joinedAt, '2020-01-05')
  assert.equal(luis.feePlanName, 'Anual')
  assert.equal(luis.mandate.iban, 'DE89••••3000')
  assert.equal(
    (await call('/import', { method: 'POST', body: { csv: 'foo,bar\n1,2' } })).status,
    400,
  )
})

test('generación de cuotas idempotente y por intervalo', async () => {
  const { call } = await setup()
  const anual = await plan(call)
  const mensual = await plan(call, { name: 'Mensual', amountCents: 500, interval: 'month' })
  const a = await socio(call, { fullName: 'Ana', feePlanId: anual, iban: IBAN1 })
  await socio(call, { fullName: 'Beto', feePlanId: mensual })
  await socio(call, { fullName: 'Sin plan' })
  const r1 = await call('/fees/generate', {
    method: 'POST',
    body: { period: '2030', dueDate: future(30) },
  })
  assert.deepEqual(r1.json.data, { created: 1, skipped: 0 })
  assert.deepEqual(
    (
      await call('/fees/generate', {
        method: 'POST',
        body: { period: '2030', dueDate: future(30) },
      })
    ).json.data,
    { created: 0, skipped: 1 },
  )
  assert.equal(
    (
      await call('/fees/generate', {
        method: 'POST',
        body: { period: '2030-03', dueDate: future(30) },
      })
    ).json.data.created,
    1,
  )
  assert.equal(
    (
      await call('/fees/generate', {
        method: 'POST',
        body: { period: '2030-Q9', dueDate: future(30) },
      })
    ).status,
    400,
  )
  assert.equal(
    (await call('/fees/generate', { method: 'POST', body: { period: '2030', dueDate: 'mañana' } }))
      .status,
    400,
  )
  const pays = (await call('/payments?period=2030')).json.data
  assert.equal(pays[0].method, 'sepa')
  assert.equal(pays[0].amountCents, 6000)
  assert.equal(pays[0].memberId, a.id)
  await call(`/plans/${anual}`, { method: 'PATCH', body: { amountCents: 9000 } })
  assert.equal((await call('/payments?period=2030')).json.data[0].amountCents, 6000)
})

test('remesa SEPA: requisitos, XML, FRST→RCUR, mandato ausente excluido y liquidación', async () => {
  const { owner, base, call } = await setup()
  const pid = await plan(call)
  await socio(call, { fullName: 'Ana', feePlanId: pid, iban: IBAN1 })
  await socio(call, { fullName: 'Beto', feePlanId: pid, iban: IBAN2 })
  const c = await socio(call, { fullName: 'Cris', feePlanId: pid })
  await call('/fees/generate', { method: 'POST', body: { period: '2031', dueDate: future(5) } })
  assert.equal(
    (await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(7) } })).status,
    400,
  ) // sin acreedor
  await configure(call)
  assert.equal(
    (await call('/sepa/batches', { method: 'POST', body: { collectionDate: past(1) } })).status,
    400,
  )
  // Cris tiene un cobro por transferencia: no entra. Le añadimos un cobro SEPA sin mandato.
  const forced = (await call('/payments?memberId=' + c.id)).json.data[0]
  await call(`/payments/${forced.id}`, {
    method: 'PATCH',
    body: { status: 'pending', method: 'sepa' },
  })
  const b = await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(7) } })
  assert.equal(b.status, 201, JSON.stringify(b.json))
  assert.equal(b.json.data.count, 2)
  assert.equal(b.json.data.skipped, 1)
  assert.equal(b.json.data.totalCents, 12000)
  const xml = await text(owner, `${base}/sepa/batches/${b.json.data.id}/xml`)
  assert.match(xml, /<NbOfTxs>2<\/NbOfTxs><CtrlSum>120\.00<\/CtrlSum>/)
  assert.equal((xml.match(/<SeqTp>FRST<\/SeqTp>/g) || []).length, 1) // un único bloque, sin RCUR
  assert.ok(!xml.includes('RCUR'))
  assert.ok(xml.includes(IBAN1) && xml.includes(IBAN2))
  assert.ok(xml.includes('Banda N'))
  assert.equal(
    (
      await s.api(`${base}/sepa/batches/${b.json.data.id}/xml`, {
        cookie: (await s.user('Out')).cookie,
      })
    ).status,
    403,
  )

  // Los dos cobros pasan a "remitted" y no pueden editarse a mano
  const rem = (await call('/payments?status=remitted')).json.data
  assert.equal(rem.length, 2)
  assert.equal(
    (await call(`/payments/${rem[0].id}`, { method: 'PATCH', body: { status: 'paid' } })).status,
    409,
  )
  // No se vuelve a incluir en otra remesa
  assert.equal(
    (await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(8) } })).status,
    400,
  )

  // Liquidación: una devolución
  assert.equal(
    (
      await call(`/sepa/batches/${b.json.data.id}/settle`, {
        method: 'POST',
        body: { failedPaymentIds: ['nope'] },
      })
    ).status,
    400,
  )
  const st = await call(`/sepa/batches/${b.json.data.id}/settle`, {
    method: 'POST',
    body: { failedPaymentIds: [rem[0].id] },
  })
  assert.deepEqual(st.json.data, { paid: 1, failed: 1 })
  assert.equal(
    (await call(`/sepa/batches/${b.json.data.id}/settle`, { method: 'POST', body: {} })).status,
    409,
  )
  const after = (await call('/payments')).json.data
  assert.equal(after.filter((p) => p.status === 'paid').length, 1)
  assert.equal(after.filter((p) => p.status === 'failed').length, 1)

  // Segundo ejercicio: los mandatos ya son RCUR
  await call('/fees/generate', { method: 'POST', body: { period: '2032', dueDate: future(5) } })
  const b2 = await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(9) } })
  assert.equal(b2.json.data.count, 2)
  const xml2 = await text(owner, `${base}/sepa/batches/${b2.json.data.id}/xml`)
  assert.ok(xml2.includes('<SeqTp>RCUR</SeqTp>') && !xml2.includes('FRST'))
})

test('un mandato revocado deja el cobro fuera de la remesa y un IBAN inválido se rechaza', async () => {
  const { call } = await setup()
  const pid = await plan(call)
  const a = await socio(call, { fullName: 'Ana', feePlanId: pid, iban: IBAN1 })
  await configure(call)
  await call('/fees/generate', { method: 'POST', body: { period: '2033', dueDate: future(5) } })
  assert.equal(
    (await call(`/members/${a.id}/mandate`, { method: 'PUT', body: { iban: 'ES00' } })).status,
    400,
  )
  assert.equal((await call(`/members/${a.id}/mandate`, { method: 'DELETE' })).status, 204)
  assert.equal((await call(`/members/${a.id}`)).json.data.mandate, null)
  assert.equal(
    (await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(7) } })).status,
    400,
  )
  assert.equal(
    (await call(`/members/${a.id}/mandate`, { method: 'PUT', body: { iban: IBAN2 } })).status,
    200,
  )
  assert.equal(
    (await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(7) } })).status,
    201,
  )
})

test('alta pública: solicitud pendiente, sin enumeración, ajustes y límite de peticiones', async () => {
  const { owner, g, call } = await setup('Coral Pública')
  const pid = await plan(call)
  const info = (await s.api('/api/groups/' + g.id, { cookie: owner.cookie })).json.data
  const user = info.username
  assert.equal((await s.api(`/api/public/societies/${user}`)).status, 404) // desactivada por defecto
  await configure(call)
  const pub = await s.api(`/api/public/societies/${user}`)
  assert.equal(pub.status, 200)
  assert.equal(pub.json.data.plans[0].id, pid)
  assert.ok(!JSON.stringify(pub.json).includes(IBAN1))
  const body = {
    fullName: 'Nuevo Socio',
    email: 'nuevo@x.es',
    planId: pid,
    iban: IBAN2,
    accept: true,
  }
  assert.equal(
    (
      await s.api(`/api/public/societies/${user}/join`, {
        method: 'POST',
        body: { ...body, accept: false },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await s.api(`/api/public/societies/${user}/join`, {
        method: 'POST',
        body: { ...body, iban: 'ES00' },
      })
    ).status,
    400,
  )
  assert.equal(
    (await s.api(`/api/public/societies/${user}/join`, { method: 'POST', body })).status,
    201,
  )
  assert.equal(
    (await s.api(`/api/public/societies/${user}/join`, { method: 'POST', body })).status,
    201,
  ) // duplicado: misma respuesta
  const pend = (await call('/members?status=pending')).json.data
  assert.equal(pend.length, 1)
  assert.equal(pend[0].mandate.iban, 'DE89••••3000')
  const notes = (await s.api('/api/notifications', { cookie: owner.cookie })).json
  assert.ok(JSON.stringify(notes).includes('Nueva solicitud de socio'))
  await call(`/members/${pend[0].id}`, { method: 'PATCH', body: { status: 'active' } })
  assert.ok((await call(`/members/${pend[0].id}`)).json.data.joinedAt)
  // límite configurado a 6 por hora: 4 usados + 2 más y el siguiente es 429
  const codes = []
  for (let i = 0; i < 4; i++)
    codes.push(
      (
        await s.api(`/api/public/societies/${user}/join`, {
          method: 'POST',
          body: { ...body, email: `n${i}@x.es` },
        })
      ).status,
    )
  assert.ok(codes.includes(429), codes.join())
  // ajustes: IBAN de acreedor inválido
  assert.equal(
    (await call('/settings', { method: 'PUT', body: { creditorIban: 'ES00' } })).status,
    400,
  )
  assert.equal((await call('/settings')).json.data.publicSignup, true)
})

test('portal: vínculo socio↔músico, conflictos y datos solo propios', async () => {
  const { owner, g, call } = await setup()
  const pid = await plan(call)
  const mus = await s.user('Mus'),
    other = await s.user('Otro')
  const mm = await g.join(mus),
    mo = await g.join(other)
  const a = await socio(call, { fullName: 'Mus Socio', feePlanId: pid, iban: IBAN1 })
  const b = await socio(call, { fullName: 'Otro Socio', feePlanId: pid })
  assert.equal((await s.api('/api/me/societies', { cookie: mus.cookie })).json.data.length, 0) // no se vincula por email
  assert.equal(
    (await call(`/members/${a.id}`, { method: 'PATCH', body: { membershipId: 'inexistente' } }))
      .status,
    404,
  )
  assert.equal(
    (await call(`/members/${a.id}`, { method: 'PATCH', body: { membershipId: mm.id } })).status,
    200,
  )
  assert.equal(
    (await call(`/members/${b.id}`, { method: 'PATCH', body: { membershipId: mm.id } })).status,
    409,
  )
  assert.equal(
    (await call(`/members/${b.id}`, { method: 'PATCH', body: { membershipId: mo.id } })).status,
    200,
  )
  await call('/fees/generate', { method: 'POST', body: { period: '2034', dueDate: future(5) } })
  await call('/mailings', { method: 'POST', body: { subject: 'Asamblea', body: 'Convocatoria' } })
  const mine = (await s.api('/api/me/societies', { cookie: mus.cookie })).json.data
  assert.equal(mine.length, 1)
  assert.equal(mine[0].id, a.id)
  assert.equal(mine[0].payments.length, 1)
  assert.equal(mine[0].mandate.iban, 'ES91••••1332')
  assert.ok(!JSON.stringify(mine).includes(IBAN1))
  assert.equal(mine[0].mailings[0].subject, 'Asamblea')
  assert.equal((await s.api('/api/me/societies')).status, 401)
  assert.equal(
    (await call(`/members/${a.id}`, { method: 'PATCH', body: { membershipId: null } })).status,
    200,
  )
  assert.equal((await s.api('/api/me/societies', { cookie: mus.cookie })).json.data.length, 0)
  void owner
})

test('junta y documentos: visibilidad por rol, tipos y tamaño', async () => {
  const { owner, g, base, call } = await setup()
  const mus = await s.user('Mus'),
    jun = await s.user('Jun'),
    out = await s.user('Out')
  const mm = await g.join(mus),
    mj = await g.join(jun)
  const a = await socio(call, { fullName: 'Socio Raso' })
  const j = await socio(call, { fullName: 'Socio Junta' })
  await call(`/members/${a.id}`, { method: 'PATCH', body: { membershipId: mm.id } })
  await call(`/members/${j.id}`, { method: 'PATCH', body: { membershipId: mj.id } })
  assert.equal(
    (await call('/board', { method: 'POST', body: { memberId: j.id, role: 'Tesorero' } })).status,
    201,
  )
  assert.equal((await call('/board', { method: 'POST', body: { role: 'Presidente' } })).status, 400)
  assert.equal(
    (await call('/board', { method: 'POST', body: { name: 'Externo', role: 'Vocal' } })).status,
    201,
  )

  const upload = async (visibility, filename = 'acta.pdf', size = 20) => {
    const fd = new FormData()
    fd.set('file', new Blob([Buffer.alloc(size, 65)]), filename)
    fd.set('title', `Doc ${visibility}`)
    fd.set('visibility', visibility)
    const r = await fetch(`${s.base}${base}/documents`, {
      method: 'POST',
      headers: { cookie: owner.cookie },
      body: fd,
    })
    return { status: r.status, json: await r.json().catch(() => ({})) }
  }
  const dAdmin = (await upload('admins')).json.data.id
  const dBoard = (await upload('board')).json.data.id
  const dMembers = (await upload('members')).json.data.id
  assert.equal((await upload('todos')).status, 400)
  assert.equal((await upload('admins', 'virus.exe')).status, 415)
  assert.equal((await upload('admins', 'noext')).status, 415)
  assert.equal((await upload('admins', 'big.pdf', 10 * 1024 * 1024 + 1)).status, 413)

  const get = (user, id) =>
    s.api(`${base}/documents/${id}`, { cookie: user.cookie }).then((r) => r.status)
  assert.deepEqual(
    [await get(owner, dAdmin), await get(owner, dBoard), await get(owner, dMembers)],
    [200, 200, 200],
  )
  assert.deepEqual(
    [await get(jun, dAdmin), await get(jun, dBoard), await get(jun, dMembers)],
    [404, 200, 200],
  )
  assert.deepEqual(
    [await get(mus, dAdmin), await get(mus, dBoard), await get(mus, dMembers)],
    [404, 404, 200],
  )
  assert.deepEqual(
    [await get(out, dAdmin), await get(out, dBoard), await get(out, dMembers)],
    [404, 404, 404],
  )
  assert.equal((await s.api(`${base}/documents/${dMembers}`)).status, 401)
  const portal = (await s.api('/api/me/societies', { cookie: mus.cookie })).json.data[0]
  assert.deepEqual(
    portal.documents.map((d) => d.id),
    [dMembers],
  )
  assert.equal(portal.board.length, 2)
  // un socio inactivo pierde los documentos
  await call(`/members/${a.id}`, { method: 'PATCH', body: { status: 'inactive' } })
  assert.equal(await get(mus, dMembers), 404)
  assert.equal((await s.api(`${base}/documents`, { cookie: mus.cookie })).status, 403)
  assert.equal((await call(`/documents/${dAdmin}`, { method: 'DELETE' })).status, 204)
  assert.equal((await call(`/documents/${dAdmin}`, { method: 'DELETE' })).status, 404)
  const bm = (await call('/board')).json.data
  assert.equal((await call(`/board/${bm[0].id}`, { method: 'DELETE' })).status, 204)
})

test('comunicaciones a socios: filtra por estado y encola emails', async () => {
  const { call } = await setup('Mailing')
  await socio(call, { fullName: 'Act', email: 'act@x.es' })
  const p = await socio(call, { fullName: 'Pen', email: 'pen@x.es', status: 'pending' })
  const r = await call('/mailings', { method: 'POST', body: { subject: 'Hola', body: 'Texto' } })
  assert.equal(r.json.data.recipients, 1)
  assert.equal(
    (
      await call('/mailings', {
        method: 'POST',
        body: { subject: 'Todos', body: 'Texto', status: 'all' },
      })
    ).json.data.recipients,
    2,
  )
  assert.equal(
    (await call('/mailings', { method: 'POST', body: { subject: 'x', body: 'y' } })).status,
    400,
  )
  assert.equal((await call('/mailings')).json.data.length, 2)
  void p
})

test('las rutas de sociedad exigen sesión', async () => {
  for (const [m, p] of [
    ['GET', '/members'],
    ['POST', '/import'],
    ['POST', '/fees/generate'],
    ['POST', '/sepa/batches'],
    ['GET', '/settings'],
  ]) {
    assert.equal(
      (await s.api(`/api/groups/x/society${p}`, { method: m, body: m === 'POST' ? {} : undefined }))
        .status,
      401,
      p,
    )
  }
})
