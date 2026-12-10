import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { startServer } from './helpers.mjs'

// Dos instancias de Legato sobre la MISMA base de datos, como varias réplicas detrás de un balanceador
// (o producción en Vercel con Turso): los límites, las tareas y las colas deben coordinarse entre ellas.
const SECRET = 'cron-compartido'
let a, b, webhook
const delivered = []

before(async () => {
  webhook = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    delivered.push(JSON.parse(Buffer.concat(chunks).toString('utf8')).subject)
    res.writeHead(200).end('{}')
  })
  await new Promise((r) => webhook.listen(3973, r))
  const env = {
    LEGATO_CRON_SECRET: SECRET,
    LEGATO_LOGIN_LIMIT: '4',
    LEGATO_RATE_LIMIT: '3',
    LEGATO_MAIL_TRANSPORT: 'webhook',
    LEGATO_MAIL_WEBHOOK: 'http://127.0.0.1:3973/send',
    // La IP del cliente sale de X-Forwarded-For: `localhost` puede conectar por IPv4 o IPv6 y repartiría
    // los intentos entre dos contadores (::1 y 127.0.0.1)
    LEGATO_TRUST_PROXY: '1',
  }
  a = await startServer({ port: 3967, name: 'shared-limits', env })
  b = await startServer({ port: 3968, name: 'shared-limits', env, keepDb: true })
})
after(() => {
  a?.stop()
  b?.stop()
  webhook?.closeAllConnections()
  webhook?.close()
})

const jobs = (s) => s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })

test('el límite de intentos de login se suma entre instancias', async () => {
  const u = await a.user('Ana')
  const bad = (s) =>
    s.api('/api/auth/login', {
      method: 'POST',
      headers: { 'x-forwarded-for': '203.0.113.7' },
      body: { email: u.email, password: 'mala-clave' },
    })
  // 4 intentos repartidos entre las dos instancias: el quinto se bloquea en cualquiera
  for (const s of [a, b, a, b]) assert.equal((await bad(s)).status, 401)
  const blocked = await bad(a)
  assert.equal(blocked.status, 429)
  assert.ok(Number(blocked.headers.get('retry-after')) > 0)
  assert.equal((await bad(b)).status, 429)
})

test('el límite de la API v1 por clave también es compartido', async () => {
  const u = await a.user('Bea')
  const key = (
    await a.api('/api/account/api-keys', {
      method: 'POST',
      cookie: u.cookie,
      body: { name: 'k', scope: 'read' },
    })
  ).json.data.key
  const v1 = (s) => s.api('/api/v1/me/groups', { headers: { 'x-api-key': key } })
  for (const s of [a, b, a]) assert.equal((await v1(s)).status, 200)
  const limited = await v1(b)
  assert.equal(limited.status, 429)
  const secs = Number(limited.headers.get('retry-after'))
  assert.ok(secs > 0 && secs <= 60)
})

test('solo una instancia ejecuta las tareas programadas a la vez', async () => {
  // Otra instancia tiene el turno: esta se salta la pasada
  a.sql()
    .prepare(
      `INSERT INTO job_leases (name, owner, expires_at) VALUES ('jobs', 'otra-instancia', ?)
       ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at`,
    )
    .run(Date.now() + 60_000)
  assert.deepEqual((await jobs(a)).json.data, { skipped: true })
  assert.deepEqual((await jobs(b)).json.data, { skipped: true })

  // El turno caduca (la instancia murió): cualquiera lo toma y al terminar lo suelta
  a.sql()
    .prepare(`UPDATE job_leases SET expires_at = ? WHERE name = 'jobs'`)
    .run(Date.now() - 1)
  const ran = (await jobs(a)).json.data
  assert.equal(ran.skipped, undefined)
  assert.ok('emails' in ran)
  assert.equal((await jobs(b)).json.data.skipped, undefined)
})

test('cada email de la cola lo envía una sola instancia', async () => {
  const insert = a
    .sql()
    .prepare(
      `INSERT INTO email_outbox (id, to_email, subject, body, status, claimed_at) VALUES (?, 'x@t.es', ?, 'Hola', ?, ?)`,
    )
  const now = Date.now()
  insert.run('pendiente', 'Pendiente', 'pending', null)
  // Reclamado hace un momento por otra instancia que lo está enviando: no se toca
  insert.run('en-curso', 'En curso', 'sending', now)
  // Reclamado hace 20 minutos por una instancia que murió: vuelve a la cola y sale
  insert.run('huerfano', 'Huérfano', 'sending', now - 20 * 60_000)

  await Promise.all([jobs(a), jobs(b)])
  await jobs(b)
  const ours = delivered.filter((s) => ['Pendiente', 'En curso', 'Huérfano'].includes(s))
  assert.deepEqual(ours.sort(), ['Huérfano', 'Pendiente'])
  const status = (id) =>
    a.sql().prepare('SELECT status FROM email_outbox WHERE id = ?').get(id).status
  assert.equal(status('pendiente'), 'sent')
  assert.equal(status('huerfano'), 'sent')
  assert.equal(status('en-curso'), 'sending')
})

test('las ventanas caducadas se borran en las tareas programadas', async () => {
  a.sql()
    .prepare('INSERT INTO rate_limits (key, n, reset_at) VALUES (?, 1, ?)')
    .run('vieja', Date.now() - 1000)
  await jobs(a)
  assert.equal(
    a.sql().prepare("SELECT COUNT(*) AS n FROM rate_limits WHERE key = 'vieja'").get().n,
    0,
  )
})
