import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { readFileSync, existsSync } from 'node:fs'
import { startServer } from './helpers.mjs'
import { parseEncryptionKey } from '../server/utils/fieldcrypto.ts'

const IBAN_SOCIO = 'ES9121000418450200051332'
const IBAN_BANDA = 'DE89370400440532013000'
const SECRET = 'cron'
const K1 = randomBytes(32).toString('base64')
const K2 = randomBytes(32).toString('hex')
const idOf = (k) =>
  createHash('sha256')
    .update(/^[0-9a-f]{64}$/.test(k) ? Buffer.from(k, 'hex') : Buffer.from(k, 'base64'))
    .digest('hex')
    .slice(0, 8)
const future = (d) => new Date(Date.now() + d * 864e5).toISOString().slice(0, 10)

let s, first
after(() => s?.stop())

const start = (name, env = {}, keepDb = false) =>
  startServer({
    port: 3946,
    name,
    keepDb,
    env: { LEGATO_CRON_SECRET: SECRET, LEGATO_REGISTER_LIMIT: '1000', ...env },
  })

/** Sociedad con IBAN de acreedor, un socio con mandato, una cuota y una remesa generada. */
async function society() {
  const owner = await s.user('Junta')
  const g = await s.group(owner, 'Banda')
  const call = (p, o = {}) =>
    s.api(`/api/groups/${g.id}/society${p}`, { cookie: owner.cookie, ...o })
  await call('/settings', {
    method: 'PUT',
    body: { creditorName: 'Banda', creditorIban: IBAN_BANDA, creditorId: 'ES12ZZZ12345678' },
  })
  const plan = (
    await call('/plans', {
      method: 'POST',
      body: { name: 'Anual', amountCents: 5000, interval: 'year' },
    })
  ).json.data.id
  const socio = (
    await call('/members', {
      method: 'POST',
      body: { fullName: 'Ana', email: 'ana@x.es', feePlanId: plan, iban: IBAN_SOCIO },
    })
  ).json.data
  await call('/fees/generate', { method: 'POST', body: { period: '2031', dueDate: future(5) } })
  const batch = (
    await call('/sepa/batches', { method: 'POST', body: { collectionDate: future(7) } })
  ).json.data
  return { owner, g, call, socio, batch }
}
const stored = () => ({
  mandate: s.sql().prepare('SELECT iban FROM sepa_mandates').get().iban,
  creditor: s.sql().prepare('SELECT creditor_iban FROM society_settings').get().creditor_iban,
  xml: s.sql().prepare('SELECT xml FROM sepa_batches').get().xml,
})
const xmlOf = async (ctx) => {
  const r = await fetch(
    `${s.base}/api/groups/${ctx.g.id}/society/sepa/batches/${ctx.batch.id}/xml`,
    {
      headers: { cookie: ctx.owner.cookie },
    },
  )
  return { status: r.status, text: await r.text() }
}

test('los IBAN y el XML de las remesas se guardan cifrados y la API sigue funcionando', async () => {
  s = await start('encryption', { LEGATO_ENCRYPTION_KEY: K1 })
  const ctx = (first = await society())
  const db = stored()
  for (const v of Object.values(db)) assert.ok(v.startsWith(`enc:v1:${idOf(K1)}:`), v.slice(0, 20))
  assert.ok(!db.mandate.includes(IBAN_SOCIO) && !db.xml.includes(IBAN_SOCIO))
  assert.ok(!db.creditor.includes(IBAN_BANDA) && !db.xml.includes(IBAN_BANDA))

  // Ningún IBAN en claro en los archivos de la BD (incluido el WAL)
  s.sql().exec('PRAGMA wal_checkpoint(FULL)')
  for (const f of ['./data/test-encryption.db', './data/test-encryption.db-wal'].filter(
    existsSync,
  )) {
    const raw = readFileSync(f).toString('latin1')
    assert.ok(!raw.includes(IBAN_SOCIO) && !raw.includes(IBAN_BANDA), f)
  }

  assert.equal((await ctx.call(`/members/${ctx.socio.id}`)).json.data.mandate.iban, 'ES91••••1332')
  assert.equal((await ctx.call('/settings')).json.data.creditorIban, IBAN_BANDA)
  const xml = await xmlOf(ctx)
  assert.ok(xml.text.includes(IBAN_SOCIO) && xml.text.includes(IBAN_BANDA))
})

test('los datos anteriores en claro se cifran con las tareas programadas', async () => {
  s.sql().prepare('UPDATE sepa_mandates SET iban = ?').run(IBAN_SOCIO)
  await s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })
  assert.ok(stored().mandate.startsWith(`enc:v1:${idOf(K1)}:`))
})

test('un valor manipulado no se descifra', async () => {
  const orig = stored().mandate
  const flipped = orig.slice(0, -2) + (orig.at(-2) === 'A' ? 'B' : 'A') + orig.at(-1)
  s.sql().prepare('UPDATE sepa_mandates SET iban = ?').run(flipped)
  const r = await first.call(`/members/${first.socio.id}`)
  assert.equal(r.status, 500)
  assert.match(r.json.statusMessage ?? r.json.message, /dañados o manipulados/)
  s.sql().prepare('UPDATE sepa_mandates SET iban = ?').run(orig)
})

test('rotación: con la clave antigua en LEGATO_ENCRYPTION_KEYS_OLD se vuelve a cifrar al arrancar', async () => {
  s.stop()
  s = await start('encryption', { LEGATO_ENCRYPTION_KEY: K2, LEGATO_ENCRYPTION_KEYS_OLD: K1 }, true)
  for (const v of Object.values(stored())) assert.ok(v.startsWith(`enc:v1:${idOf(K2)}:`))
  s.stop()
  // Ya no hace falta la antigua
  s = await start('encryption', { LEGATO_ENCRYPTION_KEY: K2 }, true)
  const groupId = s.sql().prepare('SELECT group_id FROM society_settings').get().group_id
  const email = s.sql().prepare('SELECT email FROM users LIMIT 1').get().email
  const cookie = (
    await s.api('/api/auth/login', { method: 'POST', body: { email, password: 'password1' } })
  ).cookie
  const r = await s.api(`/api/groups/${groupId}/society/settings`, { cookie })
  assert.equal(r.json.data.creditorIban, IBAN_BANDA)
})

test('sin la clave correcta no se leen los datos, pero el servidor arranca', async () => {
  s.stop()
  s = await start('encryption', { LEGATO_ENCRYPTION_KEY: randomBytes(32).toString('base64') }, true)
  const groupId = s.sql().prepare('SELECT group_id FROM society_settings').get().group_id
  const email = s.sql().prepare('SELECT email FROM users LIMIT 1').get().email
  const cookie = (
    await s.api('/api/auth/login', { method: 'POST', body: { email, password: 'password1' } })
  ).cookie
  const r = await s.api(`/api/groups/${groupId}/society/settings`, { cookie })
  assert.equal(r.status, 500)
  assert.match(r.json.statusMessage ?? r.json.message, /falta la clave/)
  assert.ok(stored().mandate.startsWith(`enc:v1:${idOf(K2)}:`), 'no se toca lo que no puede leer')
})

test('sin variable se usa una clave guardada en la BD, que se borra al pasar a la variable', async () => {
  s.stop()
  s = await start('encryption-generated')
  await society()
  const saved = s.sql().prepare(`SELECT value FROM app_config WHERE key = 'encryption_key'`).get()
  assert.ok(saved, 'clave generada y guardada')
  assert.ok(stored().mandate.startsWith(`enc:v1:${idOf(saved.value)}:`))
  s.stop()

  s = await start('encryption-generated', { LEGATO_ENCRYPTION_KEY: K1 }, true)
  for (const v of Object.values(stored())) assert.ok(v.startsWith(`enc:v1:${idOf(K1)}:`))
  assert.equal(
    s.sql().prepare(`SELECT 1 FROM app_config WHERE key = 'encryption_key'`).get(),
    undefined,
    'la BD ya no guarda ninguna clave',
  )
})

test('el reinicio de la demo conserva la clave: los IBAN de ejemplo se leen tras reiniciar', async () => {
  s.stop()
  s = await start('encryption-demo', { LEGATO_DEMO_RESET_TOKEN: 'reset', NUXT_PUBLIC_DEMO: '1' })
  const keyBefore = s
    .sql()
    .prepare(`SELECT value FROM app_config WHERE key = 'encryption_key'`)
    .get()
  const r = await s.api('/api/demo/reset', {
    method: 'POST',
    headers: { 'x-demo-reset-token': 'reset' },
  })
  assert.equal(r.status, 200, JSON.stringify(r.json))
  const keyAfter = s
    .sql()
    .prepare(`SELECT value FROM app_config WHERE key = 'encryption_key'`)
    .get()
  assert.equal(keyAfter.value, keyBefore.value)
  const ibans = s.sql().prepare('SELECT iban FROM sepa_mandates').all()
  assert.ok(ibans.length > 0)
  assert.ok(ibans.every((m) => m.iban.startsWith(`enc:v1:${idOf(keyAfter.value)}:`)))

  s.stop()
  s = await start('encryption-demo', {}, true)
  const login = await s.api('/api/auth/login', {
    method: 'POST',
    body: { email: 'admin@legato.demo', password: 'legato-demo' },
  })
  const gid = s.sql().prepare('SELECT group_id FROM sepa_mandates LIMIT 1').get().group_id
  const members = await s.api(`/api/groups/${gid}/society/members`, { cookie: login.cookie })
  assert.equal(members.status, 200)
  assert.ok(members.json.data.some((m) => /^[A-Z]{2}\d{2}••••\d{4}$/.test(m.mandate?.iban ?? '')))
})

test('valida el formato de la clave', () => {
  assert.equal(parseEncryptionKey(K1).length, 32)
  assert.equal(parseEncryptionKey(K2).length, 32)
  assert.throws(() => parseEncryptionKey('corta'), /32 bytes/)
  assert.throws(() => parseEncryptionKey(randomBytes(16).toString('hex')), /32 bytes/)
})
