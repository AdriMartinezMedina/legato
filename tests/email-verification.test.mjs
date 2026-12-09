import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHmac } from 'node:crypto'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({
    port: 3938,
    name: 'email-verification',
    env: {
      LEGATO_MAIL_TRANSPORT: 'log',
      LEGATO_BASE_URL: 'https://legato.test',
      LEGATO_SECRET: 'secreto-de-prueba',
      LEGATO_REGISTER_LIMIT: '1000',
    },
  })
})
after(() => s?.stop())

const me = async (cookie) => (await s.api('/api/auth/me', { cookie })).json.data
const verify = (token, cookie) =>
  s.api('/api/auth/verify-email', { method: 'POST', body: { token }, cookie })
const createGroup = (cookie) =>
  s.api('/api/groups', { method: 'POST', cookie, body: { displayName: 'Coro' } })

/** Token del último email de verificación enviado a `email`. */
function lastToken(email) {
  const row = s
    .sql()
    .prepare(
      `SELECT action_url FROM email_outbox WHERE to_email = ? AND subject LIKE 'Confirma%' ORDER BY rowid DESC LIMIT 1`,
    )
    .get(email)
  return row?.action_url.match(/^https:\/\/legato\.test\/verify-email\?token=(.+)$/)?.[1]
}

test('al registrarse llega el enlace; sin verificar no se puede crear agrupación', async () => {
  const u = await s.user('Nuria', { verified: false })
  assert.equal((await me(u.cookie)).emailVerified, false)
  const token = lastToken(u.email)
  assert.ok(token, 'email de verificación en la cola')

  const blocked = await createGroup(u.cookie)
  assert.equal(blocked.status, 403)
  assert.equal(blocked.json.data?.code, 'email_unverified')

  const r = await verify(token) // sin sesión: el enlace puede abrirse en otro dispositivo
  assert.equal(r.status, 200)
  assert.equal(r.json.data.sameUser, false)
  assert.equal((await me(u.cookie)).emailVerified, true)
  assert.equal((await createGroup(u.cookie)).status, 200)
  assert.equal((await verify(token, u.cookie)).status, 200, 'repetir no falla')
})

test('rechaza enlaces manipulados, caducados o de un email anterior', async () => {
  const u = await s.user('Oscar', { verified: false })
  const token = lastToken(u.email)
  const [id, exp, sig] = token.split('.')
  const sign = (email, e) =>
    createHmac('sha256', 'secreto-de-prueba')
      .update(`verify-email:${id}:${email}:${e}`)
      .digest('base64url')

  for (const bad of [`${id}.${Number(exp) + 1}.${sig}`, `${id}.${exp}.${sig}x`, 'a.b.c']) {
    assert.equal((await verify(bad)).status, 400, bad)
  }
  const past = Date.now() - 1000
  assert.equal((await verify(`${id}.${past}.${sign(u.email, past)}`)).status, 400, 'caducado')

  s.sql().prepare('UPDATE users SET email = ? WHERE id = ?').run('nuevo@t.es', u.id)
  assert.equal((await verify(token)).status, 400, 'ligado al email con el que se envió')
  assert.equal((await me(u.cookie)).emailVerified, false)
})

test('reenviar: límite de 3 por hora y nada que hacer si ya está verificado', async () => {
  const u = await s.user('Pau', { verified: false })
  const resend = () => s.api('/api/auth/resend-verification', { method: 'POST', cookie: u.cookie })
  for (let i = 0; i < 3; i++) assert.equal((await resend()).json.data.sent, true)
  assert.equal((await resend()).status, 429)

  const v = await s.user('Quim')
  const r = await s.api('/api/auth/resend-verification', { method: 'POST', cookie: v.cookie })
  assert.deepEqual(r.json.data, { alreadyVerified: true })
  assert.equal((await s.api('/api/auth/resend-verification', { method: 'POST' })).status, 401)
})

test('los avisos por email solo van a direcciones verificadas', async () => {
  const admin = await s.user('Rita')
  const g = await s.group(admin)
  const pending = await s.user('Sergi', { verified: false })
  await g.join(pending) // unirse con código no exige verificación
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Ensayo', body: 'x' },
  })
  const count = (sql, ...a) =>
    s
      .sql()
      .prepare(sql)
      .get(...a).n
  assert.equal(
    count(
      `SELECT COUNT(*) n FROM email_outbox WHERE to_email = ? AND kind = 'notification'`,
      pending.email,
    ),
    0,
  )
  assert.equal(count('SELECT COUNT(*) n FROM notifications WHERE user_id = ?', pending.id), 1)
})

test('restablecer la contraseña por email también verifica el email', async () => {
  const u = await s.user('Tere', { verified: false })
  await s.api('/api/auth/forgot', { method: 'POST', body: { email: u.email } })
  const url = s
    .sql()
    .prepare(
      `SELECT action_url FROM email_outbox WHERE to_email = ? AND subject LIKE '%contraseña%'`,
    )
    .get(u.email).action_url
  const token = new URL(url).searchParams.get('token')
  const r = await s.api('/api/auth/reset', {
    method: 'POST',
    body: { token, password: 'nueva-clave-1' },
  })
  assert.equal(r.json.data.emailVerified, true)
  assert.equal((await me(r.cookie)).emailVerified, true)
})

test('la página de verificación es pública', async () => {
  const res = await fetch(`${s.base}/verify-email?token=x`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('sin transporte de email no se exige verificar (desarrollo y demo)', async () => {
  const d = await startServer({ port: 3939, name: 'email-verification-off' })
  try {
    const u = await d.user('Uxue', { verified: false })
    assert.equal((await d.api('/api/auth/me', { cookie: u.cookie })).json.data.emailVerified, true)
    const g = await d.api('/api/groups', {
      method: 'POST',
      cookie: u.cookie,
      body: { displayName: 'Banda' },
    })
    assert.equal(g.status, 200)
    assert.equal(d.sql().prepare('SELECT COUNT(*) n FROM email_outbox').get().n, 0)
  } finally {
    d.stop()
  }
})
