import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'
import { describeUserAgent } from '../server/utils/useragent.ts'

let s
before(async () => {
  s = await startServer({
    port: 3944,
    name: 'account-security',
    env: {
      LEGATO_MAIL_TRANSPORT: 'log',
      LEGATO_BASE_URL: 'https://legato.test',
      LEGATO_REGISTER_LIMIT: '1000',
      LEGATO_LOGIN_LIMIT: '1000',
    },
  })
})
after(() => s?.stop())

const me = async (cookie) => (await s.api('/api/auth/me', { cookie })).json.data
const login = (email, password, ua) =>
  s.api('/api/auth/login', {
    method: 'POST',
    body: { email, password },
    headers: ua ? { 'user-agent': ua } : {},
  })
const post = (path, cookie, body) => s.api(path, { method: 'POST', cookie, body })
const lastEmail = (to, subjectLike) =>
  s
    .sql()
    .prepare(
      `SELECT subject, body, action_url FROM email_outbox WHERE to_email = ? AND subject LIKE ? ORDER BY rowid DESC LIMIT 1`,
    )
    .get(to, subjectLike)

const CHROME_WIN =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36'
const SAFARI_IPHONE =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'

test('cambiar la contraseña exige la actual, cierra las otras sesiones y avisa', async () => {
  const u = await s.user('Ana')
  const other = (await login(u.email, 'password1')).cookie
  const change = (currentPassword, newPassword) =>
    post('/api/account/password', u.cookie, { currentPassword, newPassword })

  assert.equal((await change('mala', 'nueva-clave-1')).status, 400)
  assert.equal((await change('password1', 'password1')).status, 400)
  assert.equal((await change('password1', 'corta')).status, 400)

  const r = await change('password1', 'nueva-clave-1')
  assert.equal(r.status, 200)
  assert.equal(r.json.data.closedSessions, 1)
  assert.equal((await me(u.cookie))?.id, u.id, 'esta sesión sigue abierta')
  assert.equal(await me(other), null, 'las demás se cierran')
  assert.equal((await login(u.email, 'nueva-clave-1')).status, 200)
  assert.match(lastEmail(u.email, '%contraseña%ha cambiado%').action_url, /\/forgot-password$/)
})

test('limita los intentos con la contraseña actual', async () => {
  const u = await s.user('Bea')
  for (let i = 0; i < 5; i++)
    assert.equal(
      (
        await post('/api/account/password', u.cookie, {
          currentPassword: 'x',
          newPassword: 'clave-nueva-1',
        })
      ).status,
      400,
    )
  const r = await post('/api/account/password', u.cookie, {
    currentPassword: 'password1',
    newPassword: 'clave-nueva-1',
  })
  assert.equal(r.status, 429)
})

test('cambiar el email: se confirma desde la dirección nueva y se avisa a la antigua', async () => {
  const u = await s.user('Carla')
  const taken = await s.user('Dani')
  const change = (email, currentPassword = 'password1') =>
    post('/api/account/email', u.cookie, { email, currentPassword })

  assert.equal((await change('nueva@t.es', 'mala')).status, 400)
  assert.equal((await change(taken.email)).status, 409)
  assert.equal((await change(u.email)).status, 400)

  const r = await change('Carla.Nueva@T.es')
  assert.deepEqual(r.json.data, { changed: false, pending: 'carla.nueva@t.es' })
  assert.equal((await me(u.cookie)).email, u.email, 'no cambia hasta confirmar')
  assert.match(lastEmail(u.email, 'Se ha pedido cambiar%').body, /carla\.nueva@t\.es/)

  const url = lastEmail('carla.nueva@t.es', 'Confirma tu nuevo email%').action_url
  const token = new URL(url).searchParams.get('token')
  assert.match(url, /^https:\/\/legato\.test\/confirm-email\?token=/)

  const ok = await post('/api/account/email/confirm', undefined, { token }) // sin sesión
  assert.equal(ok.status, 200)
  const now = await me(u.cookie)
  assert.equal(now.email, 'carla.nueva@t.es')
  assert.equal(now.emailVerified, true)
  assert.ok(lastEmail(u.email, 'Tu email de Legato ha cambiado'), 'aviso a la dirección antigua')
  assert.equal(
    (await post('/api/account/email/confirm', undefined, { token })).status,
    400,
    'un uso',
  )
  assert.equal((await login('carla.nueva@t.es', 'password1')).status, 200)
  assert.equal((await login(u.email, 'password1')).status, 401)
})

test('cambiar la contraseña anula un cambio de email pendiente', async () => {
  const u = await s.user('Edu')
  await post('/api/account/email', u.cookie, {
    email: 'edu.otro@t.es',
    currentPassword: 'password1',
  })
  const token = new URL(lastEmail('edu.otro@t.es', 'Confirma%').action_url).searchParams.get(
    'token',
  )
  await post('/api/account/password', u.cookie, {
    currentPassword: 'password1',
    newPassword: 'clave-nueva-1',
  })
  assert.equal((await post('/api/account/email/confirm', undefined, { token })).status, 400)
  assert.equal((await me(u.cookie)).email, u.email)
})

test('el email nuevo puede haberse ocupado mientras tanto', async () => {
  const u = await s.user('Flor')
  await post('/api/account/email', u.cookie, {
    email: 'flor.otra@t.es',
    currentPassword: 'password1',
  })
  const token = new URL(lastEmail('flor.otra@t.es', 'Confirma%').action_url).searchParams.get(
    'token',
  )
  await s.api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Intrusa', email: 'flor.otra@t.es', password: 'password1', acceptTerms: true },
  })
  assert.equal((await post('/api/account/email/confirm', undefined, { token })).status, 409)
})

test('sesiones: listar, cerrar una y cerrar todas las demás', async () => {
  const u = await s.user('Gema')
  const win = (await login(u.email, 'password1', CHROME_WIN)).cookie
  const phone = (await login(u.email, 'password1', SAFARI_IPHONE)).cookie
  const list = async (cookie = win) => (await s.api('/api/account/sessions', { cookie })).json.data

  const all = await list()
  assert.equal(all.length, 3)
  assert.equal(all[0].current, true)
  assert.equal(all[0].device, 'Chrome en Windows')
  assert.ok(all.some((x) => x.device === 'Safari en iOS'))
  assert.ok(
    all.every((x) => /^[a-f0-9]{16}$/.test(x.id)),
    'nunca se expone el token',
  )

  const iphone = all.find((x) => x.device === 'Safari en iOS')
  const del = (id, cookie = win) =>
    s.api(`/api/account/sessions/${id}`, { method: 'DELETE', cookie })
  assert.equal((await del(all[0].id)).status, 400, 'la actual se cierra con Salir')
  assert.equal((await del('0000000000000000')).status, 404)
  const stranger = await s.user('Hugo')
  assert.equal((await del(iphone.id, stranger.cookie)).status, 404, 'no se tocan las ajenas')

  assert.equal((await del(iphone.id)).status, 200)
  assert.equal(await me(phone), null)

  const r = await s.api('/api/account/sessions', { method: 'DELETE', cookie: win })
  assert.equal(r.json.data.closed, 1)
  assert.equal(await me(u.cookie), null)
  assert.equal((await list()).length, 1)
})

test('las acciones de cuenta no se pueden hacer con una API key', async () => {
  const u = await s.user('Ines')
  const key = (await post('/api/account/api-keys', u.cookie, { name: 'k', scope: 'write' })).json
    .data.key
  for (const [method, path] of [
    ['POST', '/api/account/password'],
    ['POST', '/api/account/email'],
    ['GET', '/api/account/sessions'],
    ['DELETE', '/api/account/sessions'],
  ]) {
    const r = await s.api(path, {
      method,
      headers: { 'x-api-key': key },
      body:
        method === 'POST'
          ? { currentPassword: 'password1', newPassword: 'x'.repeat(10) }
          : undefined,
    })
    assert.ok([401, 403].includes(r.status), `${method} ${path}: ${r.status}`)
  }
})

test('la página de confirmación es pública', async () => {
  const res = await fetch(`${s.base}/confirm-email?token=x`, { redirect: 'manual' })
  assert.equal(res.status, 200)
})

test('sin transporte el email cambia al momento, y en la demo no se tocan las cuentas de ejemplo', async () => {
  const d = await startServer({ port: 3945, name: 'account-demo', env: { NUXT_PUBLIC_DEMO: '1' } })
  try {
    const u = await d.user('Jon')
    const r = await d.api('/api/account/email', {
      method: 'POST',
      cookie: u.cookie,
      body: { email: 'jon.nuevo@t.es', currentPassword: 'password1' },
    })
    assert.deepEqual(r.json.data, { changed: true, email: 'jon.nuevo@t.es' })

    const reg = await d.api('/api/auth/register', {
      method: 'POST',
      body: {
        name: 'Demo',
        email: 'admin@legato.demo',
        password: 'legato-demo',
        acceptTerms: true,
      },
    })
    for (const [path, body] of [
      ['/api/account/password', { currentPassword: 'legato-demo', newPassword: 'otra-clave-1' }],
      ['/api/account/email', { email: 'mio@t.es', currentPassword: 'legato-demo' }],
    ]) {
      const x = await d.api(path, { method: 'POST', cookie: reg.cookie, body })
      assert.equal(x.status, 403, path)
    }
  } finally {
    d.stop()
  }
})

test('describe el navegador y el sistema a partir del User-Agent', () => {
  assert.equal(describeUserAgent(CHROME_WIN), 'Chrome en Windows')
  assert.equal(describeUserAgent(SAFARI_IPHONE), 'Safari en iOS')
  assert.equal(
    describeUserAgent(
      'Mozilla/5.0 (Linux; Android 16; Pixel 7 Build/X; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0 Mobile Safari/537.36',
    ),
    'App de Legato en Android',
  )
  assert.equal(
    describeUserAgent(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6; rv:132.0) Gecko/20100101 Firefox/132.0',
    ),
    'Firefox en macOS',
  )
  assert.equal(describeUserAgent(null), 'Dispositivo desconocido')
  assert.equal(describeUserAgent('curl/8.0'), 'Dispositivo desconocido')
})
