import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({
    port: 3949,
    name: 'notify-prefs',
    env: { LEGATO_MAIL_TRANSPORT: 'log', LEGATO_REGISTER_LIMIT: '1000' },
  })
})
after(() => s?.stop())

const prefs = (u) => s.api('/api/account/preferences', { cookie: u.cookie })
const put = (u, body) =>
  s.api('/api/account/preferences', { method: 'PUT', cookie: u.cookie, body })

/** Cuenta lo que ha recibido un usuario por cada canal para un título. */
function received(u, title) {
  const db = s.sql()
  const n = (q, ...a) => db.prepare(q).get(...a).n
  return {
    app: n('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND title = ?', u.id, title),
    email: n(
      'SELECT COUNT(*) AS n FROM email_outbox WHERE to_email = ? AND subject = ?',
      u.email,
      title,
    ),
    push: n('SELECT COUNT(*) AS n FROM push_outbox WHERE user_id = ? AND title = ?', u.id, title),
  }
}
const device = (u) =>
  s
    .sql()
    .prepare(`INSERT INTO push_subscriptions (id, user_id, kind, endpoint) VALUES (?, ?, 'fcm', ?)`)
    .run(`d-${u.id}`, u.id, `fcm:${u.id}`)

test('por defecto todo activado; la matriz devuelve categorías y canales', async () => {
  const u = await s.user('Nuevo')
  const p = (await prefs(u)).json.data
  assert.deepEqual(
    p.categories.map((c) => c.key),
    ['events', 'reminders', 'communications', 'offers', 'society'],
  )
  for (const c of p.categories) {
    assert.ok(c.label && c.description)
    assert.deepEqual(p.channels[c.key], { app: true, email: true, push: true })
  }
})

test('cada canal de cada categoría se respeta por separado', async () => {
  const admin = await s.user('Dir'),
    ana = await s.user('Ana'),
    leo = await s.user('Leo')
  const g = await s.group(admin)
  await g.join(ana)
  await g.join(leo)
  device(ana)
  device(leo)

  // Ana: comunicados solo en la app; eventos sin push. Leo: lo deja todo por defecto.
  const r = await put(ana, {
    channels: { communications: { email: false, push: false }, events: { push: false } },
  })
  assert.equal(r.status, 200)
  assert.deepEqual(r.json.data.channels.communications, { app: true, email: false, push: false })
  assert.deepEqual(r.json.data.channels.events, { app: true, email: true, push: false })
  assert.deepEqual(r.json.data.channels.reminders, { app: true, email: true, push: true })

  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Cambio de sala', body: 'x' },
  })
  assert.deepEqual(received(ana, 'Cambio de sala'), { app: 1, email: 0, push: 0 })
  assert.deepEqual(received(leo, 'Cambio de sala'), { app: 1, email: 1, push: 1 })

  await s.api(`/api/groups/${g.id}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { type: 'practice', title: 'Ensayo extra', startsAt: '2030-05-01T20:00:00' },
  })
  const evTitle = s
    .sql()
    .prepare(`SELECT title FROM notifications WHERE user_id = ? AND type = 'event_created'`)
    .get(leo.id).title
  assert.deepEqual(received(ana, evTitle), { app: 1, email: 1, push: 0 })

  // Sin «App»: el aviso no aparece en la campana, pero puede seguir llegando por email
  await put(ana, { channels: { communications: { app: false, email: true } } })
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'survey', title: 'Encuesta cena', body: 'x', options: ['Sí', 'No'] },
  })
  assert.deepEqual(received(ana, 'Encuesta cena'), { app: 0, email: 1, push: 0 })
  assert.equal(received(leo, 'Encuesta cena').app, 1)
})

test('el interruptor general de email manda sobre la matriz', async () => {
  const admin = await s.user('Jefa'),
    eva = await s.user('Eva')
  const g = await s.group(admin)
  await g.join(eva)
  await put(eva, { notifyEmail: false, channels: { communications: { email: true } } })
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Sin email', body: 'x' },
  })
  assert.deepEqual(received(eva, 'Sin email'), { app: 1, email: 0, push: 0 })
  // y reactivarlo conserva la matriz
  const p = (await put(eva, { notifyEmail: true })).json.data
  assert.equal(p.notifyEmail, true)
  assert.equal(p.channels.communications.email, true)
})

test('validación y aislamiento entre usuarios', async () => {
  const a = await s.user('Uno'),
    b = await s.user('Dos')
  assert.equal((await put(a, { channels: { nope: { email: false } } })).status, 400)
  assert.equal((await put(a, { channels: { events: { fax: false } } })).status, 400)
  assert.equal((await put(a, { channels: { events: { email: 'no' } } })).status, 400)
  assert.equal(
    (
      await s.api('/api/account/preferences', {
        method: 'PUT',
        body: { channels: { events: { email: false } } },
      })
    ).status,
    401,
  )
  await put(a, { channels: { events: { email: false } } })
  assert.equal((await prefs(b)).json.data.channels.events.email, true)
  // solo se guardan las excepciones
  const raw = s.sql().prepare('SELECT notify_prefs FROM users WHERE id = ?').get(a.id).notify_prefs
  assert.deepEqual(JSON.parse(raw), { events: { email: false } })
  await put(a, { channels: { events: { email: true } } })
  assert.equal(
    s.sql().prepare('SELECT notify_prefs FROM users WHERE id = ?').get(a.id).notify_prefs,
    '{}',
  )
})
