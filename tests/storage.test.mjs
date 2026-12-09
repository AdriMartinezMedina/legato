import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:http'
import { existsSync, readFileSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { startServer } from './helpers.mjs'

const SECRET = 'cron-storage'
const DIR = './data/test-storage-files'
const servers = new Set()
after(() => servers.forEach((s) => s.stop()))

/** Arranca un servidor que se para solo al terminar; `s.stop()` antes lo saca de la lista. */
async function start(opts) {
  const s = await startServer({ ...opts, env: { LEGATO_CRON_SECRET: SECRET, ...opts.env } })
  const stop = s.stop
  s.stop = () => {
    servers.delete(s)
    stop()
  }
  servers.add(s)
  return s
}
const jobs = (s) => s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })
const pdfBytes = (text) => Buffer.from(`%PDF-1.4\n${text}\n%%EOF`)

/** Agrupación con una obra y helpers para subir y descargar partituras y documentos. */
async function setup(s) {
  const admin = await s.user('Ana')
  const g = await s.group(admin)
  const piece = (
    await s.api(`/api/groups/${g.id}/repertoire`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { title: 'Marcha' },
    })
  ).json.data.id
  const post = async (path, fields) => {
    const f = new FormData()
    for (const [k, v] of Object.entries(fields)) f.append(k, ...(Array.isArray(v) ? v : [v]))
    const r = await fetch(s.base + path, {
      method: 'POST',
      headers: { cookie: admin.cookie },
      body: f,
    })
    return { status: r.status, json: await r.json() }
  }
  const scores = `/api/groups/${g.id}/repertoire/${piece}/scores`
  const docs = `/api/groups/${g.id}/society/documents`
  return {
    g,
    admin,
    piece,
    scores,
    docs,
    uploadScore: (bytes, name = 'marcha.pdf') =>
      post(scores, { file: [new Blob([bytes], { type: 'application/pdf' }), name] }),
    uploadDoc: (bytes, name = 'acta.pdf') =>
      post(docs, { file: [new Blob([bytes]), name], title: 'Acta', visibility: 'admins' }),
    download: (path) =>
      fetch(s.base + path, { headers: { cookie: admin.cookie }, redirect: 'manual' }),
  }
}

test('fs: los archivos salen de la BD, se descargan y se borran (también en cascada)', async () => {
  rmSync(DIR, { recursive: true, force: true })
  const s = await start({
    port: 3956,
    name: 'storage-fs',
    env: { LEGATO_STORAGE: 'fs', LEGATO_STORAGE_DIR: DIR },
  })
  const t = await setup(s)

  const up = await t.uploadScore(pdfBytes('uno'))
  assert.equal(up.status, 201)
  const row = s
    .sql()
    .prepare('SELECT storage_key, length(data) AS n FROM score_files WHERE id = ?')
    .get(up.json.data.id)
  // La clave no lleva el nombre original del archivo
  assert.equal(row.storage_key, `scores/${t.g.id}/${up.json.data.id}.pdf`)
  assert.equal(row.n, 0)
  assert.deepEqual(readFileSync(join(DIR, row.storage_key)), pdfBytes('uno'))

  const r = await t.download(`${t.scores}/${up.json.data.id}`)
  assert.equal(r.status, 200)
  assert.equal(r.headers.get('content-type'), 'application/pdf')
  assert.match(r.headers.get('content-disposition'), /marcha\.pdf/)
  assert.match(r.headers.get('cache-control'), /no-store/)
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), pdfBytes('uno'))

  const doc = await t.uploadDoc(Buffer.from('acta de la junta'))
  assert.equal(doc.status, 201)
  const docKey = `documents/${t.g.id}/${doc.json.data.id}.pdf`
  assert.ok(existsSync(join(DIR, docKey)))
  const d = await t.download(`${t.docs}/${doc.json.data.id}`)
  assert.equal(await d.text(), 'acta de la junta')

  // Borrar la partitura encola su clave; la tarea programada borra el archivo
  await s.api(`${t.scores}/${up.json.data.id}`, { method: 'DELETE', cookie: t.admin.cookie })
  assert.ok(existsSync(join(DIR, row.storage_key)))
  assert.equal((await jobs(s)).json.data.files.deleted, 1)
  assert.ok(!existsSync(join(DIR, row.storage_key)))

  await s.api(`${t.docs}/${doc.json.data.id}`, { method: 'DELETE', cookie: t.admin.cookie })
  await jobs(s)
  assert.ok(!existsSync(join(DIR, docKey)))

  // Borrar la cuenta de la única propietaria elimina la agrupación; sus partituras y documentos se borran en
  // cascada (ON DELETE CASCADE) y los triggers encolan también sus archivos
  const score = await t.uploadScore(pdfBytes('dos'))
  const scoreKey = `scores/${t.g.id}/${score.json.data.id}.pdf`
  const doc2 = await t.uploadDoc(Buffer.from('otra acta'))
  const doc2Key = `documents/${t.g.id}/${doc2.json.data.id}.pdf`
  assert.ok(existsSync(join(DIR, scoreKey)) && existsSync(join(DIR, doc2Key)))
  const gone = await s.api('/api/account/privacy/delete', {
    method: 'POST',
    cookie: t.admin.cookie,
    body: { password: 'password1', confirm: 'BORRAR' },
  })
  assert.equal(gone.status, 200)
  assert.equal(s.sql().prepare('SELECT COUNT(*) AS n FROM groups WHERE id = ?').get(t.g.id).n, 0)
  await jobs(s)
  assert.ok(!existsSync(join(DIR, scoreKey)))
  assert.ok(!existsSync(join(DIR, doc2Key)))
  assert.equal(s.sql().prepare('SELECT COUNT(*) AS n FROM storage_deletions').get().n, 0)
})

test('sin almacenamiento configurado los archivos siguen en la BD y se migran al activarlo', async () => {
  rmSync(DIR, { recursive: true, force: true })
  let s = await start({ port: 3957, name: 'storage-migrate' })
  const t = await setup(s)
  const up = await t.uploadScore(pdfBytes('antigua'))
  const doc = await t.uploadDoc(Buffer.from('estatutos'), 'estatutos.txt')
  const inline = s
    .sql()
    .prepare('SELECT storage_key, length(data) AS n FROM score_files WHERE id = ?')
    .get(up.json.data.id)
  assert.equal(inline.storage_key, null)
  assert.ok(inline.n > 0)
  s.stop()

  // Misma BD, ahora con almacenamiento externo: la tarea programada saca los archivos
  s = await start({
    port: 3957,
    name: 'storage-migrate',
    keepDb: true,
    env: { LEGATO_STORAGE: 'fs', LEGATO_STORAGE_DIR: DIR },
  })
  assert.equal((await jobs(s)).json.data.files.migrated, 2)
  const moved = s
    .sql()
    .prepare('SELECT storage_key, length(data) AS n FROM score_files WHERE id = ?')
    .get(up.json.data.id)
  assert.equal(moved.n, 0)
  assert.deepEqual(readFileSync(join(DIR, moved.storage_key)), pdfBytes('antigua'))
  assert.ok(existsSync(join(DIR, `documents/${t.g.id}/${doc.json.data.id}.txt`)))
  assert.equal((await jobs(s)).json.data.files.migrated, 0)

  const r = await fetch(`${s.base}${t.scores}/${up.json.data.id}`, {
    headers: { cookie: t.admin.cookie },
  })
  assert.deepEqual(Buffer.from(await r.arrayBuffer()), pdfBytes('antigua'))
})

test('S3: sube firmado, descarga con URL firmada de corta duración y borra', async () => {
  // S3 mínimo: guarda objetos en memoria y exige firma SigV4 (cabecera o URL firmada)
  const objects = new Map()
  const seen = []
  const fake = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://x')
    const auth = req.headers.authorization ?? ''
    const signedQuery = url.searchParams.get('X-Amz-Signature')
    seen.push({ method: req.method, path: url.pathname, auth, signedQuery })
    if (!auth.startsWith('AWS4-HMAC-SHA256 Credential=AKTEST/') && !signedQuery) {
      res.writeHead(403).end('sin firma')
      return
    }
    if (req.method === 'PUT') {
      const chunks = []
      for await (const c of req) chunks.push(c)
      objects.set(url.pathname, {
        body: Buffer.concat(chunks),
        type: req.headers['content-type'],
        disposition: req.headers['content-disposition'],
      })
      res.writeHead(200).end()
    } else if (req.method === 'GET') {
      const o = objects.get(url.pathname)
      if (!o) return res.writeHead(404).end()
      res.writeHead(200, { 'content-type': o.type, 'content-disposition': o.disposition })
      res.end(o.body)
    } else if (req.method === 'DELETE') {
      objects.delete(url.pathname)
      res.writeHead(204).end()
    } else res.writeHead(405).end()
  })
  await new Promise((r) => fake.listen(3970, r))
  after(() => {
    fake.closeAllConnections()
    fake.close()
  })

  const s = await start({
    port: 3958,
    name: 'storage-s3',
    env: {
      LEGATO_S3_ENDPOINT: 'http://127.0.0.1:3970',
      LEGATO_S3_BUCKET: 'legato-test',
      LEGATO_S3_REGION: 'auto',
      LEGATO_S3_ACCESS_KEY_ID: 'AKTEST',
      LEGATO_S3_SECRET_ACCESS_KEY: 'secreto',
    },
  })
  const t = await setup(s)
  const up = await t.uploadScore(pdfBytes('s3'), 'Marcha ñ.pdf')
  assert.equal(up.status, 201)
  const path = `/legato-test/scores/${t.g.id}/${up.json.data.id}.pdf`
  const put = seen.find((x) => x.method === 'PUT' && x.path === path)
  assert.ok(put?.auth.startsWith('AWS4-HMAC-SHA256'))
  assert.equal(objects.get(path).type, 'application/pdf')
  assert.match(objects.get(path).disposition, /Marcha%20%C3%B1\.pdf/)

  // La descarga redirige a una URL firmada que caduca; quien no es del grupo no la obtiene
  const r = await t.download(`${t.scores}/${up.json.data.id}`)
  assert.equal(r.status, 302)
  const location = new URL(r.headers.get('location'))
  assert.equal(location.origin + location.pathname, `http://127.0.0.1:3970${path}`)
  assert.equal(location.searchParams.get('X-Amz-Expires'), '300')
  assert.ok(location.searchParams.get('X-Amz-Signature'))
  assert.match(r.headers.get('cache-control'), /no-store/)
  const file = await fetch(location)
  assert.deepEqual(Buffer.from(await file.arrayBuffer()), pdfBytes('s3'))

  const stranger = await s.user('Intruso')
  const denied = await fetch(`${s.base}${t.scores}/${up.json.data.id}`, {
    headers: { cookie: stranger.cookie },
    redirect: 'manual',
  })
  assert.ok([403, 404].includes(denied.status))

  // El proveedor de almacenamiento aparece entre los subencargados de /legal
  const subs = (await s.api('/api/legal')).json.data.subprocessors
  assert.ok(
    subs.some((x) => x.name === '127.0.0.1:3970' && /partituras y documentos/.test(x.purpose)),
  )

  await s.api(`${t.scores}/${up.json.data.id}`, { method: 'DELETE', cookie: t.admin.cookie })
  await jobs(s)
  assert.ok(!objects.has(path))
  assert.ok(seen.some((x) => x.method === 'DELETE' && x.path === path))
})
