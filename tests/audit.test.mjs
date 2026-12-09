import { test, after, before } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

const IBAN = 'ES9121000418450200051332'
let s
before(async () => {
  s = await startServer({
    port: 3948,
    name: 'audit',
    env: { LEGATO_REGISTER_LIMIT: '1000', LEGATO_CRON_SECRET: 'cron' },
  })
})
after(() => s?.stop())

const log = (gid, cookie, q = '') => s.api(`/api/groups/${gid}/audit${q}`, { cookie })

test('pagos, permisos y borrados quedan registrados con autor y antes/después', async () => {
  const owner = await s.user('Duena'),
    mus = await s.user('Musico')
  const g = await s.group(owner, 'Banda')
  const mm = await g.join(mus)
  const call = (p, method, body) =>
    s.api(`/api/groups/${g.id}${p}`, { method, cookie: owner.cookie, body })

  const pay = (
    await call('/payments', 'POST', { type: 'expense', concept: 'Partituras', amount: 12.5 })
  ).json.data
  await call(`/payments/${pay.id}`, 'PATCH', { status: 'paid', method: 'cash' })
  await call(`/members/${mm.id}`, 'PATCH', { role: 'admin', permissions: ['Events'] })
  const season = (
    await call('/seasons', 'POST', {
      title: 'Temporada 2030',
      startAt: '2030-01-01',
      endAt: '2030-12-31',
    })
  ).json.data
  assert.equal((await call(`/seasons/${season.id}`, 'DELETE')).status, 204)

  const r = await log(g.id, owner.cookie)
  assert.equal(r.status, 200)
  const byAction = Object.fromEntries(r.json.data.map((e) => [e.action, e]))
  assert.match(byAction['payment.create'].summary, /Partituras.*12,50 EUR/)
  const upd = byAction['payment.update']
  assert.deepEqual(upd.before, { status: 'pending', method: null })
  assert.deepEqual(upd.after, { status: 'paid', method: 'cash' })
  assert.equal(upd.actorName, 'Duena')
  assert.equal(upd.actorEmail, owner.email)
  assert.equal(upd.via, 'app')
  const perm = byAction['member.permissions']
  assert.deepEqual(perm.before, { role: 'member', permissions: [] })
  assert.deepEqual(perm.after, { role: 'admin', permissions: ['Events'] })
  assert.equal(byAction['season.delete'].area, 'deletions')
  assert.match(byAction['season.delete'].summary, /Temporada 2030/)
  // más reciente primero
  assert.ok(r.json.data[0].createdAt >= r.json.data.at(-1).createdAt)

  // filtros por área y por persona
  const pays = (await log(g.id, owner.cookie, '?area=payments')).json.data
  assert.ok(pays.length >= 2 && pays.every((e) => e.area === 'payments'))
  assert.equal((await log(g.id, owner.cookie, `?actor=${mus.id}`)).json.data.length, 0)
  assert.ok(r.json.actors.some((a) => a.id === owner.id))
  assert.equal((await log(g.id, owner.cookie, '?area=nope')).status, 400)
  assert.equal((await log(g.id, owner.cookie, '?from=2999-01-01')).json.data.length, 0)
})

test('solo los propietarios lo leen y no se puede modificar por la API', async () => {
  const owner = await s.user('Prop'),
    adm = await s.user('Admin'),
    mus = await s.user('Mus')
  const g = await s.group(owner)
  const am = await g.join(adm)
  await g.join(mus)
  await s.api(`/api/groups/${g.id}/members/${am.id}`, {
    method: 'PATCH',
    cookie: owner.cookie,
    body: { role: 'admin', permissions: ['Payments', 'Members', 'Society'] },
  })
  assert.equal((await log(g.id, owner.cookie)).status, 200)
  assert.equal((await log(g.id, adm.cookie)).status, 403)
  assert.equal((await log(g.id, mus.cookie)).status, 403)
  assert.equal((await log(g.id, undefined)).status, 401)
  assert.equal((await log(g.id, owner.cookie, '?format=csv')).status, 200)
  assert.equal((await log(g.id, adm.cookie, '?format=csv')).status, 403)
  // otra agrupación no ve este registro
  const other = await s.user('Otro')
  await s.group(other)
  assert.equal((await log(g.id, other.cookie)).status, 403)
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE'])
    assert.ok(
      [404, 405].includes(
        (await s.api(`/api/groups/${g.id}/audit`, { method, cookie: owner.cookie, body: {} }))
          .status,
      ),
      method,
    )
  // la acción del admin parcial queda a su nombre
  await s.api(`/api/groups/${g.id}/payments`, {
    method: 'POST',
    cookie: adm.cookie,
    body: { type: 'income', concept: 'Cuota', amount: 20 },
  })
  const e = (await log(g.id, owner.cookie, `?actor=${adm.id}`)).json.data
  assert.equal(e.length, 1)
  assert.equal(e[0].actorName, 'Admin')
})

test('sociedad: el IBAN nunca se guarda en claro y el CSV exporta lo filtrado', async () => {
  const owner = await s.user('Junta')
  const g = await s.group(owner, 'Sociedad')
  const call = (p, method, body) =>
    s.api(`/api/groups/${g.id}/society${p}`, { method, cookie: owner.cookie, body })
  await call('/settings', 'PUT', {
    creditorName: 'Banda',
    creditorIban: 'DE89370400440532013000',
    creditorId: 'ES12ZZZ12345678',
  })
  const socio = (
    await call('/members', 'POST', { fullName: 'Ana Soc', email: 'ana@t.es', iban: IBAN })
  ).json.data
  await call(`/members/${socio.id}/mandate`, 'PUT', { iban: 'ES7921000813610123456789' })
  await call(`/members/${socio.id}`, 'PATCH', { phone: '600000000' })
  await call(`/members/${socio.id}/mandate`, 'DELETE')
  await call(`/members/${socio.id}`, 'DELETE')

  const rows = s.sql().prepare('SELECT * FROM audit_log WHERE group_id = ?').all(g.id)
  const dump = JSON.stringify(rows)
  for (const iban of [IBAN, 'ES7921000813610123456789', 'DE89370400440532013000'])
    assert.ok(!dump.includes(iban) && !dump.includes(iban.slice(4)), 'IBAN en claro')
  const actions = rows.map((r) => r.action)
  for (const a of [
    'society.settings.update',
    'society.member.create',
    'society.mandate.set',
    'society.member.update',
    'society.mandate.revoke',
    'society.member.delete',
  ])
    assert.ok(actions.includes(a), a)
  const mandate = rows.find((r) => r.action === 'society.mandate.set')
  assert.equal(JSON.parse(mandate.after).iban, '••••')
  const edit = rows.find((r) => r.action === 'society.member.update')
  assert.deepEqual(JSON.parse(edit.before), { phone: null })
  assert.deepEqual(JSON.parse(edit.after), { phone: '600000000' })
  assert.equal(rows.find((r) => r.action === 'society.member.delete').area, 'deletions')

  const csv = await fetch(`${s.base}/api/groups/${g.id}/audit?format=csv&area=deletions`, {
    headers: { cookie: owner.cookie },
  })
  assert.match(csv.headers.get('content-type'), /text\/csv/)
  assert.match(csv.headers.get('content-disposition'), /attachment; filename="auditoria-/)
  const text = await csv.text()
  const lines = text.trim().split('\r\n')
  assert.match(lines[0], /^fecha,area,accion,resumen/)
  assert.equal(lines.length, 2)
  assert.match(lines[1], /society\.member\.delete/)
  assert.ok(!text.includes(IBAN))
})

test('paginación por cursor y purga por antigüedad', async () => {
  const owner = await s.user('Pag')
  const g = await s.group(owner)
  for (let i = 0; i < 5; i++)
    await s.api(`/api/groups/${g.id}/payments`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { type: 'expense', concept: `Gasto ${i}`, amount: 1 },
    })
  const p1 = (await log(g.id, owner.cookie, '?limit=3')).json
  assert.equal(p1.data.length, 3)
  assert.ok(p1.nextCursor)
  const p2 = (await log(g.id, owner.cookie, `?limit=3&cursor=${p1.nextCursor}`)).json
  assert.equal(p2.data.length, 2)
  assert.equal(p2.nextCursor, null)
  const ids = new Set([...p1.data, ...p2.data].map((e) => e.id))
  assert.equal(ids.size, 5)

  // una entrada de hace 3 años se purga en la siguiente pasada de mantenimiento
  s.sql()
    .prepare(`UPDATE audit_log SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?`)
    .run(p2.data[1].id)
  const r = await s.api('/api/jobs/run', {
    method: 'POST',
    headers: { 'x-cron-secret': 'cron' },
  })
  assert.equal(r.status, 200)
  const left = (await log(g.id, owner.cookie, '?limit=50')).json.data
  assert.equal(left.length, 4)
})
