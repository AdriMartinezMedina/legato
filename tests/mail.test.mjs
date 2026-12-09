import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer as createHttpServer } from 'node:http'
import { createServer as createTcpServer } from 'node:net'
import { DatabaseSync } from 'node:sqlite'
import { startServer } from './helpers.mjs'

const SECRET = 'cron-secret'
const BASE = 'https://legato.test'

/** Simula las API HTTP de Resend y Postmark: guarda cada petición y puede responder con error. */
function mockApi(port) {
  const m = { requests: [], fail: false }
  m.server = createHttpServer((req, res) => {
    let raw = ''
    req.on('data', (c) => (raw += c))
    req.on('end', () => {
      m.requests.push({ path: req.url, headers: req.headers, body: JSON.parse(raw || '{}') })
      res.writeHead(m.fail ? 500 : 200, { 'content-type': 'application/json' })
      res.end(m.fail ? '{"message":"caído"}' : '{"id":"ok"}')
    })
  }).listen(port)
  return m
}

/** Servidor SMTP mínimo: acepta todo y guarda el DATA de cada mensaje. */
function mockSmtp(port) {
  const m = { messages: [] }
  m.server = createTcpServer((sock) => {
    let buf = '',
      data = false
    sock.write('220 mock ESMTP\r\n')
    sock.on('data', (chunk) => {
      buf += chunk
      if (data) {
        const end = buf.indexOf('\r\n.\r\n')
        if (end < 0) return
        m.messages.push(buf.slice(0, end))
        buf = buf.slice(end + 5)
        data = false
        sock.write('250 OK\r\n')
      }
      let i
      while (!data && (i = buf.indexOf('\r\n')) >= 0) {
        const line = buf.slice(0, i)
        buf = buf.slice(i + 2)
        const cmd = line.slice(0, 4).toUpperCase()
        if (cmd === 'EHLO') sock.write('250-mock\r\n250 8BITMIME\r\n')
        else if (cmd === 'DATA') {
          data = true
          sock.write('354 go\r\n')
        } else if (cmd === 'QUIT') sock.end('221 bye\r\n')
        else sock.write('250 OK\r\n')
      }
    })
  }).listen(port)
  return m
}

const env = (extra) => ({
  LEGATO_CRON_SECRET: SECRET,
  LEGATO_BASE_URL: BASE,
  LEGATO_MAIL_FROM: 'Legato <avisos@legato.test>',
  LEGATO_RATE_LIMIT: '1000',
  LEGATO_REGISTER_LIMIT: '1000',
  ...extra,
})
const flush = (s) =>
  s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })

let s, db, resend
before(async () => {
  resend = mockApi(3933)
  s = await startServer({
    port: 3932,
    name: 'mail',
    env: env({
      LEGATO_MAIL_TRANSPORT: 'resend',
      LEGATO_RESEND_KEY: 're_test',
      LEGATO_MAIL_API_BASE: 'http://localhost:3933',
    }),
  })
  db = new DatabaseSync('./data/test-mail.db')
})
after(() => {
  s?.stop()
  resend?.server.close()
  db?.close()
})

/** Grupo con un admin y un músico; el admin publica un anuncio y se envía la cola. */
async function announce() {
  const admin = await s.user('Ana')
  const musician = await s.user('Luis')
  const g = await s.group(admin, 'Banda de Llíria')
  await g.join(musician)
  await flush(s) // salen los emails de verificación del registro
  resend.requests.length = 0
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      format: 'post',
      title: 'Ensayo general',
      body: 'El sábado <a las 10>.\n\nTraed atril.',
    },
  })
  await flush(s)
  const sent = resend.requests.find((r) => r.body.to[0] === musician.email)
  return { admin, musician, g, sent }
}

const unsubscribeUrl = (req) => req.body.headers['List-Unsubscribe'].slice(1, -1)

test('los avisos salen por Resend con HTML, texto plano y remitente de la agrupación', async () => {
  const { admin, sent } = await announce()
  assert.ok(sent, 'el músico recibe el aviso')
  assert.ok(!resend.requests.some((r) => r.body.to[0] === admin.email), 'quien publica no')
  assert.equal(sent.path, '/emails')
  assert.equal(sent.headers.authorization, 'Bearer re_test')
  const b = sent.body
  assert.equal(b.from, '"Banda de Llíria vía Legato" <avisos@legato.test>')
  assert.equal(b.subject, 'Ensayo general')
  assert.match(b.html, /^<!doctype html>/)
  assert.ok(b.html.includes('El sábado &lt;a las 10&gt;.'), 'el texto del usuario se escapa')
  assert.ok(!b.html.includes('<a las 10>'))
  assert.match(b.html, /href="https:\/\/legato\.test\/groups\/[\w-]+\/communications"/)
  assert.match(b.text, /Abrir en Legato: https:\/\/legato\.test\/groups\//)
  assert.match(b.text, /Darte de baja: https:\/\/legato\.test\/unsubscribe\?t=/)
  assert.equal(b.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click')
  assert.match(
    unsubscribeUrl(sent),
    /^https:\/\/legato\.test\/api\/email\/unsubscribe\?t=user%3A[\w-]+%3Acommunications\./,
  )
})

test('la baja con un clic (RFC 8058) silencia por email solo esa categoría', async () => {
  const { musician, g, admin, sent } = await announce()
  const url = new URL(unsubscribeUrl(sent))
  const r = await s.api(url.pathname + url.search, {
    method: 'POST',
    body: 'List-Unsubscribe=One-Click',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
  })
  assert.equal(r.status, 200)
  assert.equal(r.json.data.kind, 'notification')
  assert.equal(r.json.data.category, 'Comunicados')
  const prefs = await s.api('/api/account/preferences', { cookie: musician.cookie })
  assert.equal(prefs.json.data.notifyEmail, true, 'el resto de avisos por email sigue activo')
  assert.deepEqual(prefs.json.data.channels.communications, { app: true, email: false, push: true })
  assert.equal(prefs.json.data.channels.events.email, true)

  resend.requests.length = 0
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Otro', body: 'x' },
  })
  await flush(s)
  assert.ok(!resend.requests.some((q) => q.body.to[0] === musician.email))
})

test('un enlace de baja manipulado no sirve', async () => {
  const { sent, admin } = await announce()
  const t = new URL(unsubscribeUrl(sent)).searchParams.get('t')
  const forged = t.replace(/^user:[\w-]+/, `user:${admin.id}`)
  for (const bad of [forged, 'user:x', 'nada', `${t}x`]) {
    const r = await s.api(`/api/email/unsubscribe?t=${encodeURIComponent(bad)}`, { method: 'POST' })
    assert.equal(r.status, 400, bad)
  }
  const prefs = await s.api('/api/account/preferences', { cookie: admin.cookie })
  assert.equal(prefs.json.data.notifyEmail, true)
})

test('comunicados de la sociedad: baja del socio y alta de nuevo al cambiar el email', async () => {
  const admin = await s.user('Junta')
  const g = await s.group(admin, 'Sociedad Musical')
  const call = (p, o = {}) =>
    s.api(`/api/groups/${g.id}/society${p}`, { cookie: admin.cookie, ...o })
  const socio = (
    await call('/members', { method: 'POST', body: { fullName: 'Pepa', email: 'pepa@x.es' } })
  ).json.data
  await call('/members', { method: 'POST', body: { fullName: 'Toni', email: 'toni@x.es' } })
  const mail = (subject) =>
    call('/mailings', {
      method: 'POST',
      body: { subject, body: 'Asamblea el día 3', status: 'all' },
    })

  resend.requests.length = 0
  assert.equal((await mail('Asamblea')).json.data.recipients, 2)
  await flush(s)
  const toPepa = resend.requests.find((r) => r.body.to[0] === 'pepa@x.es')
  assert.equal(toPepa.body.from, '"Sociedad Musical vía Legato" <avisos@legato.test>')
  assert.match(toPepa.body.text, /como socio o socia de Sociedad Musical/)

  const url = new URL(unsubscribeUrl(toPepa))
  const r = await s.api(url.pathname + url.search, { method: 'POST' })
  assert.deepEqual(r.json.data, { kind: 'society', group: 'Sociedad Musical' })
  assert.equal((await call(`/members/${socio.id}`)).json.data.emailOptOut, true)
  assert.equal((await mail('Otra')).json.data.recipients, 1, 'ya no se le envía')

  await call(`/members/${socio.id}`, { method: 'PATCH', body: { email: 'pepa2@x.es' } })
  assert.equal((await call(`/members/${socio.id}`)).json.data.emailOptOut, false)
})

test('los emails de cuenta no llevan baja y los fallos se reintentan hasta 5 veces', async () => {
  db.prepare(`DELETE FROM email_outbox WHERE status = 'pending'`).run()
  db.prepare(
    `INSERT INTO email_outbox (id, to_email, subject, body) VALUES ('tx1', 'x@x.es', 'Cuenta', 'Hola')`,
  ).run()
  resend.requests.length = 0
  await flush(s)
  const tx = resend.requests.find((r) => r.body.to[0] === 'x@x.es')
  assert.equal(tx.body.from, 'Legato <avisos@legato.test>')
  assert.equal(tx.body.headers['List-Unsubscribe'], undefined)
  assert.ok(!tx.body.text.includes('Darte de baja'))

  db.prepare(
    `INSERT INTO email_outbox (id, to_email, subject, body) VALUES ('tx2', 'y@x.es', 'Cuenta', 'Hola')`,
  ).run()
  resend.fail = true
  try {
    for (let i = 0; i < 6; i++) await flush(s)
  } finally {
    resend.fail = false
  }
  const row = db.prepare(`SELECT status, attempts, error FROM email_outbox WHERE id = 'tx2'`).get()
  assert.equal(row.status, 'failed')
  assert.equal(row.attempts, 5)
  assert.match(row.error, /HTTP 500/)
})

test('la página de baja es pública', async () => {
  const res = await fetch(`http://localhost:3932/unsubscribe?t=x`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('Postmark: separa lo transaccional de los avisos en streams distintos', async () => {
  const pm = mockApi(3935)
  const p = await startServer({
    port: 3934,
    name: 'mail-postmark',
    env: env({
      LEGATO_MAIL_TRANSPORT: 'postmark',
      LEGATO_POSTMARK_TOKEN: 'pm_test',
      LEGATO_MAIL_API_BASE: 'http://localhost:3935',
    }),
  })
  const pdb = new DatabaseSync('./data/test-mail-postmark.db')
  try {
    const admin = await p.user('Ana')
    const u = await p.user('Luis')
    const g = await p.group(admin)
    await g.join(u)
    await flush(p) // salen los emails de verificación del registro
    pm.requests.length = 0
    await p.api(`/api/groups/${g.id}/communications`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { format: 'post', title: 'Aviso', body: 'x' },
    })
    pdb
      .prepare(
        `INSERT INTO email_outbox (id, to_email, subject, body) VALUES ('tx', 'z@x.es', 'Cuenta', 'Hola')`,
      )
      .run()
    await flush(p)
    const notice = pm.requests.find((r) => r.body.To === u.email)
    const tx = pm.requests.find((r) => r.body.To === 'z@x.es')
    assert.equal(notice.path, '/email')
    assert.equal(notice.headers['x-postmark-server-token'], 'pm_test')
    assert.equal(notice.body.MessageStream, 'broadcast')
    assert.ok(notice.body.Headers.some((h) => h.Name === 'List-Unsubscribe'))
    assert.match(notice.body.HtmlBody, /<!doctype html>/)
    assert.equal(tx.body.MessageStream, 'outbound')
  } finally {
    p.stop()
    pm.server.close()
    pdb.close()
  }
})

test('SMTP: envía con nodemailer un mensaje multiparte con cabeceras de baja', async () => {
  const smtp = mockSmtp(3937)
  const p = await startServer({
    port: 3936,
    name: 'mail-smtp',
    env: env({ LEGATO_MAIL_TRANSPORT: 'smtp', LEGATO_SMTP_URL: 'smtp://localhost:3937' }),
  })
  try {
    const admin = await p.user('Ana')
    const u = await p.user('Luis')
    const g = await p.group(admin)
    await g.join(u)
    await flush(p) // salen los emails de verificación del registro
    smtp.messages.length = 0
    await p.api(`/api/groups/${g.id}/communications`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { format: 'post', title: 'Aviso por SMTP', body: 'x' },
    })
    const r = await flush(p)
    assert.equal(r.json.data.emails, 1)
    const msg = smtp.messages.find((x) => x.includes(u.email))
    assert.ok(msg, 'el servidor SMTP recibe el mensaje')
    assert.match(msg, /^Subject: Aviso por SMTP/m)
    assert.match(msg, /^List-Unsubscribe:\s+<https:\/\/legato\.test\/api\/email\/unsubscribe/m)
    assert.match(msg, /multipart\/alternative/)
    assert.match(msg, /text\/html/)
  } finally {
    p.stop()
    smtp.server.close()
  }
})
