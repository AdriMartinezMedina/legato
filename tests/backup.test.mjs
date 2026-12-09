import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { readFileSync, rmSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { startServer } from './helpers.mjs'

const SECRET = 'cron-backup'
const DB = './data/test-backup.db'
const SUMMARY = './data/test-backup-summary.md'
let s, scoreId

/** Ejecuta el verificador de copias y devuelve su código de salida y lo que imprime. */
const verify = (file, env = {}) =>
  new Promise((resolve) => {
    execFile(
      'node',
      ['scripts/verify-backup.mjs', file],
      { env: { ...process.env, GITHUB_STEP_SUMMARY: '', ...env } },
      (err, stdout) => resolve({ code: err ? err.code : 0, out: stdout }),
    )
  })
const setHeartbeat = (iso) => {
  const db = new DatabaseSync(DB)
  db.prepare("UPDATE app_config SET value = ? WHERE key = 'heartbeat_at'").run(iso)
  db.close()
}

before(async () => {
  s = await startServer({ port: 3959, name: 'backup', env: { LEGATO_CRON_SECRET: SECRET } })
  const admin = await s.user('Ana')
  const g = await s.group(admin)
  const piece = (
    await s.api(`/api/groups/${g.id}/repertoire`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { title: 'Marcha' },
    })
  ).json.data.id
  const f = new FormData()
  f.append('file', new Blob(['%PDF-1.4\nx\n%%EOF']), 'marcha.pdf')
  scoreId = (
    await (
      await fetch(`${s.base}/api/groups/${g.id}/repertoire/${piece}/scores`, {
        method: 'POST',
        headers: { cookie: admin.cookie },
        body: f,
      })
    ).json()
  ).data.id
  // Las tareas programadas escriben el latido que mide la frescura de la copia
  await s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })
  s.stop()
})
after(() => rmSync(SUMMARY, { force: true }))

test('una copia sana pasa la verificación y deja el informe para GitHub', async () => {
  rmSync(SUMMARY, { force: true })
  const r = await verify(DB, { GITHUB_STEP_SUMMARY: SUMMARY })
  assert.equal(r.code, 0, r.out)
  assert.match(r.out, /✔ Integridad de SQLite — ok/)
  assert.match(r.out, /✔ Claves foráneas — ok/)
  assert.match(r.out, /✔ Tablas principales/)
  assert.match(r.out, /users: 1 · groups: 1/)
  assert.match(r.out, /✔ Frescura — último latido hace 0 min/)
  const md = readFileSync(SUMMARY, 'utf8')
  assert.match(md, /Restauración de la copia: ✅ correcta/)
  // No vuelca valores de app_config (hay claves)
  assert.doesNotMatch(r.out + md, /encryption_key|vapid/i)
})

test('falla si la copia está atrasada más que el RPO', async () => {
  setHeartbeat(new Date(Date.now() - 3 * 3600e3).toISOString())
  const r = await verify(DB)
  assert.equal(r.code, 1)
  assert.match(r.out, /✖ Frescura — último latido hace 180 min \(máximo 60\)/)
  assert.equal((await verify(DB, { BACKUP_MAX_AGE_MINUTES: '240' })).code, 0)
  setHeartbeat(new Date().toISOString())
})

test('falla con una BD sin las tablas de Legato o sin archivo', async () => {
  const empty = './data/test-backup-empty.db'
  rmSync(empty, { force: true })
  const e = new DatabaseSync(empty)
  e.exec('CREATE TABLE otra (x)')
  e.close()
  const r = await verify(empty)
  assert.equal(r.code, 1)
  assert.match(r.out, /✖ Tablas principales — faltan users, groups/)
  rmSync(empty, { force: true })

  const none = await verify('./data/no-existe.db')
  assert.equal(none.code, 1)
  assert.match(none.out, /✖ Archivo de la copia — no existe/)
})

test('comprueba en el bucket una muestra de los archivos referenciados', async () => {
  const db = new DatabaseSync(DB)
  db.prepare('UPDATE score_files SET storage_key = ? WHERE id = ?').run('scores/g/ok.pdf', scoreId)
  db.close()
  let present = new Set(['/bucket/scores/g/ok.pdf'])
  const heads = []
  const fake = createServer((req, res) => {
    heads.push({ method: req.method, auth: req.headers.authorization ?? '' })
    res.writeHead(present.has(new URL(req.url, 'http://x').pathname) ? 200 : 404).end()
  })
  await new Promise((r) => fake.listen(3971, r))
  const env = {
    LEGATO_S3_ENDPOINT: 'http://127.0.0.1:3971',
    LEGATO_S3_BUCKET: 'bucket',
    LEGATO_S3_ACCESS_KEY_ID: 'AKTEST',
    LEGATO_S3_SECRET_ACCESS_KEY: 'secreto',
  }
  try {
    const ok = await verify(DB, env)
    assert.equal(ok.code, 0, ok.out)
    assert.match(ok.out, /✔ Archivos en el bucket — 1 de 1 presentes/)
    assert.ok(heads.every((h) => h.method === 'HEAD' && h.auth.startsWith('AWS4-HMAC-SHA256')))

    present = new Set()
    const lost = await verify(DB, env)
    assert.equal(lost.code, 1)
    assert.match(
      lost.out,
      /✖ Archivos en el bucket — 1 de 1 no están: scores\/g\/ok\.pdf \(HTTP 404\)/,
    )
  } finally {
    fake.closeAllConnections()
    fake.close()
  }
})
