import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { startServer } from './helpers.mjs'

let s, ai
const aiCalls = []
let aiAnswer = { instrumentId: 'oboe', confidence: 0.9 }

before(async () => {
  ai = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      aiCalls.push({ auth: req.headers.authorization, body: JSON.parse(raw) })
      res.setHeader('content-type', 'application/json')
      if (aiAnswer === 'error') {
        res.statusCode = 500
        return res.end('{}')
      }
      res.end(
        JSON.stringify({
          choices: [
            {
              message: {
                content: typeof aiAnswer === 'string' ? aiAnswer : JSON.stringify(aiAnswer),
              },
            },
          ],
        }),
      )
    })
  })
  await new Promise((r) => ai.listen(3929, r))
  s = await startServer({
    port: 3928,
    name: 'scoresai',
    env: { LEGATO_AI_URL: 'http://localhost:3929/v1/chat/completions', LEGATO_AI_KEY: 'k-test' },
  })
})
after(() => {
  s?.stop()
  ai?.close()
})

const pdf = (text) =>
  `%PDF-1.4\n1 0 obj\n<< /Length 10 >>\nstream\nBT (${text}) Tj ET\nendstream\nendobj\n%%EOF`
async function setup() {
  const admin = await s.user('Dir'),
    mus = await s.user('Mus')
  const g = await s.group(admin)
  await g.join(mus, 'clarinete')
  const piece = (
    await s.api(`/api/groups/${g.id}/repertoire`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { title: 'Obra' },
    })
  ).json.data.id
  const base = `/api/groups/${g.id}/repertoire/${piece}/scores`
  const upload = (filename, content, fields = { autoClassify: 'true' }, cookie = admin.cookie) => {
    const f = new FormData()
    f.append('file', new Blob([content], { type: 'application/pdf' }), filename)
    for (const [k, v] of Object.entries(fields)) f.append(k, v)
    return fetch(s.base + base, { method: 'POST', headers: { cookie }, body: f }).then(
      async (r) => ({ status: r.status, json: await r.json() }),
    )
  }
  const list = (cookie = admin.cookie) => s.api(base, { cookie }).then((r) => r.json.data)
  return { admin, mus, g, base, upload, list }
}

test('autoClasificación: por nombre, por texto y sin identificar', async () => {
  const { upload, list, mus } = await setup()
  aiAnswer = 'error'
  const byName = (await upload('Marcha - Clarinete 1.pdf', pdf('x'))).json.data
  assert.equal(byName.instrumentId, 'clarinete')
  assert.equal(byName.classification.source, 'filename')

  const byText = (await upload('scan1.pdf', pdf('Trombon 2'))).json.data
  assert.equal(byText.instrumentId, 'trombon')
  assert.equal(byText.classification.source, 'text')

  const unknown = (await upload('scan2.pdf', pdf('Pasodoble'))).json.data
  assert.equal(unknown.instrumentId, null) // la IA falla -> queda como general
  assert.equal(unknown.classification.instrumentId, null)

  // sin autoClassify no se clasifica; un instrumento explícito manda sobre la IA
  const manual = (await upload('Tuba.pdf', pdf('x'), {})).json.data
  assert.equal(manual.instrumentId, null)
  assert.equal(manual.classification, null)
  const explicit = (
    await upload('Clarinete.pdf', pdf('x'), { instrumentId: 'flauta', autoClassify: 'true' })
  ).json.data
  assert.equal(explicit.instrumentId, 'flauta')

  const rows = await list()
  const r = rows.find((x) => x.id === byName.id)
  assert.equal(r.classificationSource, 'filename')
  assert.ok(r.classificationConfidence >= 0.6)
  assert.equal(rows.find((x) => x.id === manual.id).classificationSource, null)
  // el clarinetista ve la suya y las generales, no la de trombón
  const mine = (await list(mus.cookie)).map((x) => x.filename).sort()
  assert.deepEqual(mine, ['Marcha - Clarinete 1.pdf', 'Tuba.pdf', 'scan2.pdf'])
})

test('modelo de IA: se consulta solo si la heurística duda y se validan sus respuestas', async () => {
  const { upload } = await setup()
  const n = aiCalls.length
  aiAnswer = { instrumentId: 'oboe', confidence: 0.9 }
  assert.equal((await upload('Clarinete.pdf', pdf('x'))).json.data.instrumentId, 'clarinete')
  assert.equal(aiCalls.length, n) // el nombre era concluyente: no se llama a la IA

  const r = (await upload('scan3.pdf', pdf('Pasodoble'))).json.data
  assert.equal(r.instrumentId, 'oboe')
  assert.equal(r.classification.source, 'ai')
  const call = aiCalls.at(-1)
  assert.equal(call.auth, 'Bearer k-test')
  assert.equal(call.body.temperature, 0)
  assert.match(call.body.messages[1].content, /scan3\.pdf/)
  assert.match(call.body.messages[0].content, /clarinete/)

  aiAnswer = { instrumentId: 'kazoo', confidence: 1 } // instrumento inventado
  assert.equal((await upload('scan4.pdf', pdf('Pasodoble'))).json.data.instrumentId, null)
  aiAnswer = { instrumentId: 'oboe', confidence: 0.3 } // poca confianza
  const low = (await upload('scan5.pdf', pdf('Pasodoble'))).json.data
  assert.equal(low.instrumentId, null)
  aiAnswer = 'esto no es json'
  assert.equal((await upload('scan6.pdf', pdf('Pasodoble'))).json.data.instrumentId, null)
})

test('corrección manual y reclasificación', async () => {
  const { upload, list, base, admin, mus } = await setup()
  aiAnswer = 'error'
  const sc = (await upload('scan.pdf', pdf('Pasodoble'))).json.data
  const patch = (body, cookie = admin.cookie, id = sc.id) =>
    s.api(`${base}/${id}`, { method: 'PATCH', cookie, body })

  assert.equal((await patch({ instrumentId: 'tuba' }, mus.cookie)).status, 403)
  assert.equal((await patch({ instrumentId: 'tuba' }, null)).status, 401)
  assert.equal((await patch({ instrumentId: 'kazoo' })).status, 400)
  assert.equal((await patch({})).status, 400)
  assert.equal((await patch({ instrumentId: 'tuba' }, admin.cookie, 'no-existe')).status, 404)
  assert.equal((await patch({ instrumentId: 'tuba' })).status, 200)
  let row = (await list()).find((x) => x.id === sc.id)
  assert.equal(row.instrumentId, 'tuba')
  assert.equal(row.classificationSource, null) // lo fijó una persona

  assert.equal((await patch({ instrumentId: null })).status, 200) // vuelve a general
  assert.equal((await list()).find((x) => x.id === sc.id).instrumentId, null)

  // reclasificar: sin resultado no toca nada; con IA aplica
  const none = (await patch({ reclassify: true })).json.data
  assert.equal(none.applied, false)
  aiAnswer = { instrumentId: 'fagot', confidence: 0.95 }
  const ok = (await patch({ reclassify: true })).json.data
  assert.equal(ok.applied, true)
  row = (await list()).find((x) => x.id === sc.id)
  assert.equal(row.instrumentId, 'fagot')
  assert.equal(row.classificationSource, 'ai')
})

test('el grupo no puede tocar partituras de otro grupo', async () => {
  const a = await setup(),
    b = await setup()
  const sc = (await a.upload('Tuba.pdf', pdf('x'))).json.data
  assert.equal(
    (
      await s.api(`${a.base}/${sc.id}`, {
        method: 'PATCH',
        cookie: b.admin.cookie,
        body: { instrumentId: 'flauta' },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await s.api(`${b.base}/${sc.id}`, {
        method: 'PATCH',
        cookie: b.admin.cookie,
        body: { instrumentId: 'flauta' },
      })
    ).status,
    404,
  )
})
