import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { gunzipSync } from 'node:zlib'
import { startServer } from './helpers.mjs'

const SECRET = 'cron-observabilidad'
const DSN = 'http://clavepublica@127.0.0.1:3972/42'
let s, fake
/** Envelopes recibidos por el Sentry simulado: cabeceras, tipo de cada item y su contenido. */
const envelopes = []

before(async () => {
  fake = createServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    let body = Buffer.concat(chunks)
    if (req.headers['content-encoding'] === 'gzip') body = gunzipSync(body)
    const lines = body.toString('utf8').split('\n').filter(Boolean)
    const items = []
    for (let i = 1; i + 1 < lines.length; i += 2)
      items.push({ type: JSON.parse(lines[i]).type, payload: JSON.parse(lines[i + 1]) })
    envelopes.push({ path: req.url, raw: body.toString('utf8'), items })
    res.writeHead(200, { 'content-type': 'application/json' }).end('{}')
  })
  await new Promise((r) => fake.listen(3972, r))
  s = await startServer({
    port: 3960,
    name: 'observability',
    env: {
      LEGATO_CRON_SECRET: SECRET,
      // Solo el del servidor, como la integración de Vercel: el navegador lo hereda
      SENTRY_DSN: DSN,
      LEGATO_TRUST_PROXY: '1',
      // Transporte que siempre falla: los emails se quedan pendientes
      LEGATO_MAIL_TRANSPORT: 'webhook',
      LEGATO_MAIL_WEBHOOK: 'http://127.0.0.1:9/send',
    },
  })
})
after(() => {
  s?.stop()
  fake?.closeAllConnections()
  fake?.close()
})

/** Espera a que llegue al Sentry simulado un evento que cumpla `match`. */
async function waitEvent(match) {
  for (let i = 0; i < 50; i++) {
    for (const e of envelopes)
      for (const it of e.items)
        if (it.type === 'event' && match(it.payload)) return { ...it, envelope: e }
    await new Promise((r) => setTimeout(r, 100))
  }
  throw new Error('no llegó el evento a Sentry')
}

test('cada respuesta lleva un requestId; detrás de un proxy de confianza se respeta el que llega', async () => {
  const a = await s.api('/api/health')
  const b = await s.api('/api/health')
  const idA = a.headers.get('x-request-id')
  assert.match(idA, /^[0-9a-f-]{36}$/)
  assert.notEqual(idA, b.headers.get('x-request-id'))
  const page = await fetch(s.base + '/login')
  assert.ok(page.headers.get('x-request-id'))

  const fromProxy = await s.api('/api/health', { headers: { 'x-request-id': 'caddy-1234abcd' } })
  assert.equal(fromProxy.headers.get('x-request-id'), 'caddy-1234abcd')
  // Valores raros no se aceptan
  const bad = await s.api('/api/health', { headers: { 'x-request-id': 'x y<z>' } })
  assert.notEqual(bad.headers.get('x-request-id'), 'x y<z>')
})

test('un error 500 llega a Sentry con su requestId y sin cookies ni datos personales', async () => {
  const u = await s.user('Ana')
  assert.equal(
    (await s.api('/api/jobs/error-test', { method: 'POST', headers: { 'x-cron-secret': 'no' } }))
      .status,
    404,
  )
  const r = await s.api('/api/jobs/error-test?email=ana@t.es&token=supersecreto', {
    method: 'POST',
    cookie: u.cookie,
    headers: { 'x-cron-secret': SECRET },
  })
  assert.equal(r.status, 500)
  const requestId = r.headers.get('x-request-id')
  const ev = await waitEvent((p) =>
    p.exception?.values?.some((v) => /Error de prueba de la monitorización/.test(v.value)),
  )
  assert.equal(ev.payload.tags.requestId, requestId)
  assert.equal(ev.payload.tags.route, '/api/jobs/error-test')
  assert.equal(ev.payload.tags.method, 'POST')
  assert.match(ev.payload.release, /^legato@\d+\.\d+\.\d+/)
  assert.match(ev.envelope.path, /^\/api\/42\/envelope\//)
  // Nada de la sesión, el secreto ni la query
  const cookieValue = u.cookie.split('=')[1]
  for (const leaked of [cookieValue, SECRET, 'supersecreto', 'ana@t.es'])
    assert.ok(!ev.envelope.raw.includes(leaked), `no debe salir ${leaked}`)
  // Los errores 4xx no se envían
  assert.equal((await s.api('/api/groups/no-existe', { cookie: u.cookie })).status >= 400, true)
  await new Promise((r) => setTimeout(r, 300))
  assert.ok(
    !envelopes.some((e) =>
      e.items.some((it) => it.type === 'event' && /no-existe/.test(JSON.stringify(it.payload))),
    ),
  )
})

test('una cola de email atascada avisa en Sentry una vez por hora', async () => {
  const old = new Date(Date.now() - 2 * 3600e3).toISOString().replace('T', ' ').slice(0, 19)
  s.sql()
    .prepare(
      `INSERT INTO email_outbox (id, to_email, subject, body, created_at) VALUES ('atascado', 'x@t.es', 'Aviso', 'Hola', ?)`,
    )
    .run(old)
  const jobs = () =>
    s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })
  const first = (await jobs()).json.data.queues
  assert.ok(first.email.stuck >= 1)
  assert.equal(first.email.alert, true)
  assert.equal(first.push.alert, false)
  const ev = await waitEvent(
    (p) =>
      p.message === 'Cola de email atascada' || p.logentry?.message === 'Cola de email atascada',
  )
  assert.equal(ev.payload.level, 'error')
  assert.ok(ev.payload.extra.stuck >= 1)
  // Sigue atascada, pero no se repite el aviso en la misma hora
  const second = (await jobs()).json.data.queues
  assert.ok(second.email.stuck >= 1)
  assert.equal(second.email.alert, false)
})

test('la CSP deja enviar errores al servicio y aparece como subencargado', async () => {
  const page = await fetch(s.base + '/login')
  assert.match(
    page.headers.get('content-security-policy'),
    /connect-src 'self' http:\/\/127\.0\.0\.1:3972/,
  )
  assert.match(await page.text(), /sentryDsn:"http:\/\/clavepublica@127\.0\.0\.1:3972\/42"/)
  const subs = (await s.api('/api/legal')).json.data.subprocessors
  assert.ok(subs.some((x) => x.name === '127.0.0.1:3972' && /errores técnicos/.test(x.purpose)))
})
