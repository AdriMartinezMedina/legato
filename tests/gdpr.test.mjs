import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

const IBAN = 'ES9121000418450200051332'
const SECRET = 'cron'
let s
before(async () => {
  s = await startServer({
    port: 3953,
    name: 'gdpr',
    env: {
      LEGATO_MAIL_TRANSPORT: 'log',
      LEGATO_REGISTER_LIMIT: '1000',
      LEGATO_CRON_SECRET: SECRET,
    },
  })
})
after(() => s?.stop())

const register = (body) =>
  s.api('/api/auth/register', {
    method: 'POST',
    body: { password: 'password1', acceptTerms: true, ...body },
  })
const lastEmail = (to) =>
  s.sql().prepare('SELECT * FROM email_outbox WHERE to_email = ? ORDER BY rowid DESC').get(to)
const exportData = (u, password = 'password1') =>
  s.api('/api/account/privacy/export', { method: 'POST', cookie: u.cookie, body: { password } })
const del = (u, body = { password: 'password1', confirm: 'BORRAR' }) =>
  s.api('/api/account/privacy/delete', { method: 'POST', cookie: u.cookie, body })

test('registro: hay que aceptar los términos y queda constancia del consentimiento', async () => {
  const no = await s.api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Sin', email: 'sin@t.es', password: 'password1' },
  })
  assert.equal(no.status, 400)
  const no2 = await register({ name: 'Sin', email: 'sin@t.es', acceptTerms: false })
  assert.equal(no2.status, 400)

  const r = await s.api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Con', email: 'con@t.es', password: 'password1', acceptTerms: true },
    headers: { 'user-agent': 'NavegadorDePrueba/1.0' },
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.data.parentalConsentPending, false)
  const rows = s
    .sql()
    .prepare('SELECT kind, version, ip, user_agent FROM consents WHERE user_id = ? ORDER BY kind')
    .all(r.json.data.id)
  assert.deepEqual(
    rows.map((c) => c.kind),
    ['privacy', 'terms'],
  )
  for (const c of rows) {
    assert.match(c.version, /^\d{4}-\d{2}$/)
    assert.ok(c.ip)
    assert.equal(c.user_agent, 'NavegadorDePrueba/1.0')
  }
})

test('menores de 14: sin autorización del tutor no se unen ni crean agrupaciones', async () => {
  // validación de los datos del tutor
  assert.equal((await register({ name: 'Peque', email: 'peque@t.es', minor: true })).status, 400)
  assert.equal(
    (
      await register({
        name: 'Peque',
        email: 'peque@t.es',
        minor: true,
        guardianName: 'Madre',
        guardianEmail: 'peque@t.es',
      })
    ).status,
    400,
  )
  const r = await register({
    name: 'Peque',
    email: 'peque@t.es',
    minor: true,
    guardianName: 'Madre Peque',
    guardianEmail: 'madre@t.es',
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.data.parentalConsentPending, true)
  const kid = { cookie: r.cookie, id: r.json.data.id }
  s.sql()
    .prepare('UPDATE users SET email_verified_at = ? WHERE id = ?')
    .run(new Date().toISOString(), kid.id)

  const mail = lastEmail('madre@t.es')
  assert.match(mail.subject, /Peque necesita tu autorización/)
  const token = new URL(mail.action_url).searchParams.get('token')

  const admin = await s.user('Directora')
  const g = await s.group(admin)
  const join = await s.api('/api/groups/join', {
    method: 'POST',
    cookie: kid.cookie,
    body: { code: g.code },
  })
  assert.equal(join.status, 403)
  assert.equal(join.json.data?.code, 'parental_consent_pending')
  const create = await s.api('/api/groups', {
    method: 'POST',
    cookie: kid.cookie,
    body: { displayName: 'Mi banda' },
  })
  assert.equal(create.status, 403)

  // token manipulado o ajeno
  const bad = await s.api('/api/auth/parental-consent', {
    method: 'POST',
    body: { token: token.replace(/.$/, (c) => (c === 'a' ? 'b' : 'a')) },
  })
  assert.equal(bad.status, 400)
  // la vista previa no autoriza nada
  const preview = await s.api('/api/auth/parental-consent', {
    method: 'POST',
    body: { token, preview: true },
  })
  assert.equal(preview.json.data.name, 'Peque')
  assert.equal(
    (await s.api('/api/auth/me', { cookie: kid.cookie })).json.data.parentalConsentPending,
    true,
  )
  // reenviar la solicitud
  assert.equal(
    (await s.api('/api/auth/resend-parental', { method: 'POST', cookie: kid.cookie })).json.data
      .sent,
    true,
  )

  const ok = await s.api('/api/auth/parental-consent', { method: 'POST', body: { token } })
  assert.equal(ok.status, 200)
  assert.equal(
    (await s.api('/api/auth/me', { cookie: kid.cookie })).json.data.parentalConsentPending,
    false,
  )
  const consent = s
    .sql()
    .prepare(`SELECT detail FROM consents WHERE user_id = ? AND kind = 'parental'`)
    .get(kid.id)
  assert.deepEqual(JSON.parse(consent.detail), {
    guardianName: 'Madre Peque',
    guardianEmail: 'madre@t.es',
  })
  assert.equal(
    (
      await s.api('/api/groups/join', {
        method: 'POST',
        cookie: kid.cookie,
        body: { code: g.code },
      })
    ).status,
    200,
  )
})

test('exportar mis datos: todo lo mío, nada de otros, y con contraseña', async () => {
  const owner = await s.user('Junta'),
    me = await s.user('Socia'),
    other = await s.user('Ajeno')
  const g = await s.group(owner, 'Banda Export')
  const mm = await g.join(me)
  await g.join(other)
  const call = (p, method, body, cookie = owner.cookie) =>
    s.api(`/api/groups/${g.id}${p}`, { method, cookie, body })
  const ev = (
    await call('/events', 'POST', {
      type: 'practice',
      title: 'Ensayo exportable',
      startsAt: '2030-02-01T20:00:00',
    })
  ).json.data.ids[0]
  await call(`/events/${ev}/rsvp`, 'PUT', { forecast: 'confirmed' }, me.cookie)
  await call('/payments', 'POST', {
    type: 'expense',
    concept: 'Cuota ensayo',
    amount: 5,
    membershipId: mm.id,
  })
  const socio = (
    await call('/society/members', 'POST', {
      fullName: 'Socia Completa',
      email: me.email,
      iban: IBAN,
    })
  ).json.data
  await call(`/society/members/${socio.id}`, 'PATCH', { membershipId: mm.id })

  assert.equal((await exportData(me, 'mala')).status, 400)
  assert.equal(
    (await s.api('/api/account/privacy/export', { method: 'POST', body: {} })).status,
    401,
  )
  const r = await fetch(`${s.base}/api/account/privacy/export`, {
    method: 'POST',
    headers: { cookie: me.cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ password: 'password1' }),
  })
  assert.equal(r.status, 200)
  assert.match(r.headers.get('content-disposition'), /attachment; filename="legato-mis-datos-/)
  const d = await r.json()
  assert.equal(d.format, 'legato-export/1')
  assert.equal(d.account.email, me.email)
  assert.deepEqual(d.consents.map((c) => c.kind).sort(), ['privacy', 'terms'])
  const ms = d.memberships.find((m) => m.group === 'Banda Export')
  assert.ok(ms)
  assert.equal(ms.events.find((e) => e.title === 'Ensayo exportable')?.forecast, 'confirmed')
  assert.equal(ms.payments[0].concept, 'Cuota ensayo')
  assert.equal(d.society[0].fullName, 'Socia Completa')
  assert.equal(d.society[0].mandates[0].iban, IBAN, 'su propio IBAN, completo')
  const text = JSON.stringify(d)
  assert.ok(!text.includes(other.email), 'datos de otra persona')
  assert.ok(!text.includes('password_hash') && !/"token"/.test(text))
  assert.ok(d.sessions.length >= 1 && !('token' in d.sessions[0]))
})

test('borrar la cuenta: anonimiza el historial, desvincula al socio y cierra la sesión', async () => {
  const owner = await s.user('Prop'),
    me = await s.user('Borrable')
  const g = await s.group(owner, 'Banda Historial')
  const mm = await g.join(me)
  const call = (p, method, body, cookie = owner.cookie) =>
    s.api(`/api/groups/${g.id}${p}`, { method, cookie, body })
  const past = (
    await call('/events', 'POST', {
      type: 'practice',
      title: 'Ensayo pasado',
      startsAt: '2020-02-01T20:00:00',
    })
  ).json.data.ids[0]
  s.sql()
    .prepare(`UPDATE event_players SET attended = 1, remarks = 'llegó tarde' WHERE event_id = ?`)
    .run(past)
  await call('/payments', 'POST', {
    type: 'expense',
    concept: 'Viaje',
    amount: 9,
    membershipId: mm.id,
  })
  const socio = (
    await call('/society/members', 'POST', { fullName: 'Socio Borrable', email: me.email })
  ).json.data
  await call(`/society/members/${socio.id}`, 'PATCH', { membershipId: mm.id })
  // una acción suya queda en la auditoría de otra agrupación propia
  const mine = await s.group(me, 'Banda Propia')

  assert.equal((await del(me, { password: 'password1', confirm: 'no' })).status, 400)
  assert.equal((await del(me, { password: 'mala', confirm: 'BORRAR' })).status, 400)
  const plan = (await s.api('/api/account/privacy/deletion', { cookie: me.cookie })).json.data
  assert.deepEqual(plan.blockers, [])
  assert.deepEqual(
    plan.groupsToDelete.map((x) => x.name),
    ['Banda Propia'],
  )

  const r = await del(me)
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.data.deletedGroups, ['Banda Propia'])
  assert.equal((await s.api('/api/auth/me', { cookie: me.cookie })).json.data, null)
  const db = s.sql()
  assert.equal(db.prepare('SELECT 1 FROM users WHERE id = ?').get(me.id), undefined)
  assert.equal(db.prepare('SELECT 1 FROM groups WHERE id = ?').get(mine.id), undefined)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM sessions WHERE user_id = ?').get(me.id).n, 0)
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM consents WHERE user_id = ?').get(me.id).n, 0)

  // el historial sigue en la agrupación, sin identificar a la persona
  const m = db.prepare('SELECT * FROM memberships WHERE id = ?').get(mm.id)
  assert.equal(m.user_id, null)
  assert.equal(m.display_name, 'Exmiembro')
  assert.ok(m.left_at)
  const p = db
    .prepare('SELECT * FROM event_players WHERE event_id = ? AND membership_id = ?')
    .get(past, mm.id)
  assert.equal(p.attended, 1)
  assert.equal(p.remarks, null)
  assert.equal(
    db.prepare('SELECT COUNT(*) AS n FROM payments WHERE membership_id = ?').get(mm.id).n,
    1,
  )
  const sm = db.prepare('SELECT * FROM society_members WHERE id = ?').get(socio.id)
  assert.equal(sm.user_id, null)
  assert.equal(sm.membership_id, null)
  assert.equal(sm.full_name, 'Socio Borrable', 'la ficha de socio es de la sociedad')
  // nada en la BD apunta ya a su email, salvo la ficha de socio y el aviso de borrado
  const audit = db.prepare('SELECT * FROM audit_log WHERE actor_name = ?').all('Exmiembro')
  for (const a of audit) assert.equal(a.actor_email, null)
  assert.match(lastEmail(me.email).subject, /se ha borrado/)
  // el propietario sigue viendo la lista de músicos con el exmiembro fuera
  const members = (await call('/members', 'GET')).json.data
  assert.ok(!members.some((x) => x.id === mm.id))
  // y puede volver a registrarse con el mismo email
  assert.equal((await register({ name: 'Vuelve', email: me.email })).status, 200)
})

test('borrar la cuenta: el único propietario con más músicos no puede', async () => {
  const owner = await s.user('Unico'),
    mus = await s.user('Musico')
  const g = await s.group(owner, 'Banda Bloqueante')
  const mm = await g.join(mus)
  const plan = (await s.api('/api/account/privacy/deletion', { cookie: owner.cookie })).json.data
  assert.equal(plan.blockers.length, 1)
  assert.equal(plan.blockers[0].name, 'Banda Bloqueante')
  const r = await del(owner)
  assert.equal(r.status, 409)
  assert.equal(r.json.data.blockers[0].groupId, g.id)
  // con otro propietario, ya puede
  await s.api(`/api/groups/${g.id}/members/${mm.id}`, {
    method: 'PATCH',
    cookie: owner.cookie,
    body: { role: 'admin', permissions: ['Owner'] },
  })
  assert.equal((await del(owner)).status, 200)
  assert.ok(s.sql().prepare('SELECT 1 FROM groups WHERE id = ?').get(g.id), 'la banda sigue')
})

test('API keys y OAuth no sirven para exportar ni borrar', async () => {
  const u = await s.user('Clave')
  const key = (
    await s.api('/api/account/api-keys', {
      method: 'POST',
      cookie: u.cookie,
      body: { name: 'k', scope: 'write' },
    })
  ).json.data
  const token = key.key ?? key.token ?? key.secret
  for (const path of ['/api/account/privacy/export', '/api/account/privacy/delete'])
    assert.notEqual(
      (
        await s.api(path, {
          method: 'POST',
          headers: { authorization: `Bearer ${token}` },
          body: { password: 'password1', confirm: 'BORRAR' },
        })
      ).status,
      200,
      path,
    )
  assert.ok(s.sql().prepare('SELECT 1 FROM users WHERE id = ?').get(u.id))
})
