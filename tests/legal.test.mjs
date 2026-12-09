import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

const PAGES = ['aviso-legal', 'privacidad', 'cookies', 'terminos', 'dpa']
const OPERATOR = {
  LEGATO_LEGAL_NAME: 'Música Abierta S.L.',
  LEGATO_LEGAL_NIF: 'B12345678',
  LEGATO_LEGAL_ADDRESS: 'Calle Mayor 1, 46001 València',
  LEGATO_LEGAL_EMAIL: 'privacidad@legato.test',
  LEGATO_LEGAL_HOSTING: 'Hetzner Online GmbH (Alemania)',
}

let s
before(async () => {
  s = await startServer({
    port: 3954,
    name: 'legal',
    env: {
      ...OPERATOR,
      LEGATO_CRON_SECRET: 'cron',
      LEGATO_MAIL_TRANSPORT: 'resend',
      LEGATO_RESEND_KEY: 're_x',
      // Nunca salir a Internet: puerto local cerrado (los envíos fallan y se reintentan)
      LEGATO_MAIL_API_BASE: 'http://127.0.0.1:9',
      STRIPE_SECRET_KEY: 'sk_test_x',
      LEGATO_AI_URL: 'https://ia.example.com/v1/chat',
    },
  })
})
after(() => s?.stop())

test('las páginas legales son públicas y muestran al titular', async () => {
  for (const p of PAGES) {
    const r = await fetch(`${s.base}/legal/${p}`, { redirect: 'manual' })
    assert.equal(r.status, 200, p)
    const html = await r.text()
    assert.ok(html.includes('Música Abierta S.L.') || p === 'cookies' || p === 'terminos', p)
    assert.ok(!html.includes('aún no ha configurado'), p)
    // enlaces cruzados entre los textos
    for (const q of PAGES) assert.ok(html.includes(`href="/legal/${q}"`), `${p} → ${q}`)
  }
  const priv = await (await fetch(`${s.base}/legal/privacidad`)).text()
  assert.ok(priv.includes('B12345678'))
  assert.ok(priv.includes('www.aepd.es'))
  // los plazos publicados son los que aplica purgeExpired()
  const text = priv.replace(/<!--.*?-->/g, '').replace(/<[^>]+>/g, ' ')
  assert.match(text, /Avisos de la app:\s*365 días/)
  assert.match(text, /Registro de actividad de las agrupaciones:\s*730 días/)
  // /legal lleva a la política de privacidad
  const page = await fetch(`${s.base}/legal`)
  assert.ok((await page.text()).includes('Política de privacidad'))
})

test('los subencargados salen de la configuración real', async () => {
  const d = (await s.api('/api/legal')).json.data
  assert.equal(d.operator.configured, true)
  assert.match(d.version, /^\d{4}-\d{2}$/)
  const names = d.subprocessors.map((p) => p.name)
  assert.deepEqual(names, [
    'Hetzner Online GmbH (Alemania)',
    'Resend, Inc.',
    'Stripe Payments Europe, Ltd.',
    'ia.example.com',
  ])
  assert.equal(d.payments, true)
  assert.deepEqual(d.retention, {
    sessionDays: 30,
    notificationsDays: 365,
    emailLogDays: 90,
    pushLogDays: 30,
    auditDays: 730,
  })
  const dpa = await (await fetch(`${s.base}/legal/dpa`)).text()
  for (const n of names) assert.ok(dpa.includes(n), n)
})

test('sin configurar, las páginas lo advierten y la API lo indica', async () => {
  const bare = await startServer({ port: 3955, name: 'legal-bare' })
  try {
    const d = (await bare.api('/api/legal')).json.data
    assert.equal(d.operator.configured, false)
    assert.deepEqual(d.subprocessors, [])
    assert.equal(d.payments, false)
    const html = await (await fetch(`${bare.base}/legal/aviso-legal`)).text()
    assert.ok(html.includes('aún no ha configurado los datos de su titular'))
    const terms = await (await fetch(`${bare.base}/legal/terminos`)).text()
    assert.ok(!terms.includes('Planes y pagos'), 'sin Stripe no hay sección de pagos')
  } finally {
    bare.stop()
  }
})

test('crear una agrupación registra la aceptación del encargo del tratamiento', async () => {
  const u = await s.user('Fundadora')
  const g = await s.group(u, 'Banda DPA')
  const row = s
    .sql()
    .prepare(`SELECT version, detail FROM consents WHERE user_id = ? AND kind = 'dpa'`)
    .get(u.id)
  assert.ok(row)
  assert.deepEqual(JSON.parse(row.detail), { groupId: g.id })
})

test('se cumplen los plazos de conservación publicados', async () => {
  const u = await s.user('Antigua')
  const db = s.sql()
  const ins = db.prepare(
    `INSERT INTO notifications (id, user_id, type, title, created_at) VALUES (?, ?, 'post', ?, ?)`,
  )
  ins.run('n-old', u.id, 'Vieja', '2020-01-01 00:00:00')
  ins.run('n-new', u.id, 'Reciente', new Date().toISOString().replace('T', ' ').slice(0, 19))
  const mail = db.prepare(
    `INSERT INTO email_outbox (id, to_email, subject, body, status, created_at) VALUES (?, ?, 's', 'b', ?, ?)`,
  )
  mail.run('m-sent-old', 'x@t.es', 'sent', '2020-01-01 00:00:00')
  mail.run('m-pending-old', 'y@t.es', 'pending', '2020-01-01 00:00:00')
  const r = await s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': 'cron' } })
  assert.equal(r.status, 200)
  const ids = (t) =>
    db
      .prepare(`SELECT id FROM ${t} WHERE id IN ('n-old','n-new','m-sent-old','m-pending-old')`)
      .all()
      .map((x) => x.id)
  assert.deepEqual(ids('notifications'), ['n-new'])
  // los pendientes no se pierden aunque sean antiguos
  assert.deepEqual(ids('email_outbox'), ['m-pending-old'])
})
