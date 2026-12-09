import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { startServer } from './helpers.mjs'

let s, db
before(async () => {
  s = await startServer({
    port: 3931,
    name: 'password-reset',
    env: { LEGATO_BASE_URL: 'https://legato.test', LEGATO_RESET_LIMIT: '3' },
  })
  db = new DatabaseSync('./data/test-password-reset.db')
})
after(() => {
  s?.stop()
  db?.close()
})

/** Último enlace de recuperación encolado para `email`; devuelve el token. */
function lastToken(email) {
  const m = db
    .prepare(
      `SELECT action_url FROM email_outbox WHERE to_email = ? AND subject LIKE '%contraseña%' ORDER BY rowid DESC LIMIT 1`,
    )
    .get(email)
  return m?.action_url?.match(/^https:\/\/legato\.test\/reset-password\?token=([a-f0-9]{64})$/)?.[1]
}

const forgot = (email, headers) =>
  s.api('/api/auth/forgot', { method: 'POST', body: { email }, headers })
const reset = (token, password) =>
  s.api('/api/auth/reset', { method: 'POST', body: { token, password } })
const login = (email, password) =>
  s.api('/api/auth/login', { method: 'POST', body: { email, password } })

test('restablece la contraseña, cierra todas las sesiones y abre una nueva', async () => {
  const u = await s.user('Rosa')
  const other = (await login(u.email, 'password1')).cookie
  assert.equal((await forgot(u.email.toUpperCase())).status, 200)

  const token = lastToken(u.email)
  assert.ok(token, 'el email lleva el enlace con LEGATO_BASE_URL')
  const stored = db.prepare('SELECT token_hash FROM password_resets').all()
  assert.ok(
    stored.every((r) => r.token_hash !== token),
    'en la BD solo está el hash',
  )

  const r = await reset(token, 'nueva-clave-1')
  assert.equal(r.status, 200)
  assert.equal(r.json.data.email, u.email)
  assert.ok(r.cookie, 'inicia sesión')
  const me = async (cookie) => (await s.api('/api/auth/me', { cookie })).json.data
  assert.equal((await me(r.cookie))?.id, u.id)

  for (const c of [u.cookie, other]) assert.equal(await me(c), null, 'sesiones antiguas cerradas')
  assert.equal((await login(u.email, 'password1')).status, 401)
  assert.equal((await login(u.email, 'nueva-clave-1')).status, 200)
})

test('el token solo sirve una vez y el nuevo invalida el anterior', async () => {
  const u = await s.user('Ivan')
  await forgot(u.email)
  const first = lastToken(u.email)
  assert.ok(first)
  await forgot(u.email)
  const second = lastToken(u.email)
  assert.notEqual(first, second)
  assert.equal((await reset(first, 'otra-clave-1')).status, 400)
  assert.equal((await reset(second, 'otra-clave-1')).status, 200)
  assert.equal((await reset(second, 'otra-clave-2')).status, 400)
})

test('el token caducado no sirve', async () => {
  const u = await s.user('Marta')
  await forgot(u.email)
  const token = lastToken(u.email)
  db.prepare('UPDATE password_resets SET expires_at = ? WHERE user_id = ?').run(
    new Date(Date.now() - 1000).toISOString(),
    u.id,
  )
  assert.equal((await reset(token, 'clave-nueva-1')).status, 400)
  assert.equal((await login(u.email, 'password1')).status, 200)
})

test('no revela si el email existe y valida la entrada', async () => {
  const before = db.prepare('SELECT COUNT(*) n FROM email_outbox').get().n
  const r = await forgot('nadie@t.es')
  assert.equal(r.status, 200)
  assert.deepEqual(r.json, { data: { ok: true } })
  assert.equal(db.prepare('SELECT COUNT(*) n FROM email_outbox').get().n, before)

  assert.equal((await forgot('no-es-un-email')).status, 400)
  assert.equal((await reset('abc', 'clave-nueva-1')).status, 400)
  assert.equal((await reset('a'.repeat(64), 'corta')).status, 400)
  assert.equal((await reset('a'.repeat(64), 'clave-nueva-1')).status, 400)
})

test('limita las solicitudes por email', async () => {
  const u = await s.user('Lola')
  for (let i = 0; i < 3; i++) assert.equal((await forgot(u.email)).status, 200)
  const r = await forgot(u.email)
  assert.equal(r.status, 429)
  assert.ok(r.headers.get('retry-after'))
})

test('las páginas de recuperación son públicas', async () => {
  for (const p of ['/forgot-password', '/reset-password?token=' + 'a'.repeat(64)]) {
    const res = await fetch(`http://localhost:3931${p}`, { redirect: 'manual' })
    assert.equal(res.status, 200, p)
  }
})
