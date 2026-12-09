import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { startServer } from './helpers.mjs'

// Producción en Vercel: cron de Vercel (GET con Bearer), reinicio de demo bloqueado fuera de la demo
// y arranque que se niega a usar una BD efímera.
let s
before(async () => {
  s = await startServer({
    port: 3974,
    name: 'vercel',
    env: { CRON_SECRET: 'cron-vercel', LEGATO_DEMO_RESET_TOKEN: 'reset', NUXT_PUBLIC_DEMO: '' },
  })
})
after(() => s?.stop())

test('GET /api/jobs/run lanza las tareas solo con el Bearer de CRON_SECRET', async () => {
  assert.equal((await s.api('/api/jobs/run')).status, 404)
  const bad = await s.api('/api/jobs/run', { headers: { authorization: 'Bearer otro' } })
  assert.equal(bad.status, 404)
  const ok = await s.api('/api/jobs/run', { headers: { authorization: 'Bearer cron-vercel' } })
  assert.equal(ok.status, 200, JSON.stringify(ok.json))
  assert.ok(ok.json.data)
  // CRON_SECRET no abre el disparo por POST, que usa LEGATO_CRON_SECRET
  const post = await s.api('/api/jobs/run', {
    method: 'POST',
    headers: { 'x-cron-secret': 'cron-vercel' },
  })
  assert.equal(post.status, 404)
})

test('el reinicio de la demo no existe fuera de la demo aunque haya token', async () => {
  const r = await s.api('/api/demo/reset', {
    method: 'POST',
    headers: { 'x-demo-reset-token': 'reset' },
  })
  assert.equal(r.status, 404)
  assert.ok(s.sql().prepare('SELECT count(*) AS n FROM instruments').get().n > 0)
})

test('vercel-start no arranca producción sin BD remota', () => {
  const env = { ...process.env, PORT: '3975' }
  for (const k of ['TURSO_DATABASE_URL', 'LEGATO_DB', 'NUXT_PUBLIC_DEMO']) delete env[k]
  env.LEGATO_DB = '/tmp/legato.db'
  const r = spawnSync('node', ['scripts/vercel-start.mjs'], {
    env,
    encoding: 'utf8',
    timeout: 20_000,
  })
  assert.equal(r.status, 1)
  assert.match(r.stderr, /sin BD remota/)
})
