import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({ port: 3941, name: 'seasons-questions' })
})
after(() => s.stop())

const at = (d, h = '19:00:00') => `${d}T${h}`

test('temporadas: CRUD, permisos y filtrado de estadísticas', async () => {
  const admin = await s.user('Ana'),
    mus = await s.user('Bea')
  const g = await s.group(admin)
  const bea = await g.join(mus)
  const base = `/api/groups/${g.id}`
  const post = (url, cookie, body, method = 'POST') => s.api(base + url, { method, cookie, body })

  const e1 = (
    await post('/events', admin.cookie, {
      type: 'practice',
      title: 'Vieja',
      startsAt: at('2020-01-10'),
    })
  ).json.data.ids[0]
  const e2 = (
    await post('/events', admin.cookie, {
      type: 'practice',
      title: 'Nueva',
      startsAt: at('2026-02-10'),
    })
  ).json.data.ids[0]
  for (const e of [e1, e2])
    await s.api(`${base}/events/${e}/attendance`, {
      method: 'PUT',
      cookie: admin.cookie,
      body: { membershipId: bea.id, attended: true },
    })

  assert.equal(
    (await post('/seasons', mus.cookie, { title: 'X', startAt: '2026-01-01', endAt: '2026-12-31' }))
      .status,
    403,
  )
  assert.equal(
    (
      await post('/seasons', admin.cookie, {
        title: 'X',
        startAt: '2026-12-31',
        endAt: '2026-01-01',
      })
    ).status,
    400,
  )
  const sn = (
    await post('/seasons', admin.cookie, {
      title: '2026',
      startAt: '2026-01-01',
      endAt: '2026-12-31',
    })
  ).json.data
  assert.ok(sn.id)

  const detail = (await s.api(base, { cookie: mus.cookie })).json.data
  assert.equal(detail.seasons[0].title, '2026')

  const all = (await s.api(`${base}/attendance`, { cookie: admin.cookie })).json.data.overall
  const filtered = (await s.api(`${base}/attendance?seasonId=${sn.id}`, { cookie: admin.cookie }))
    .json.data.overall
  assert.equal(all.attended, 2)
  assert.equal(filtered.attended, 1)
  assert.equal(
    (await s.api(`${base}/attendance?seasonId=nope`, { cookie: admin.cookie })).status,
    404,
  )

  assert.equal(
    (await post(`/seasons/${sn.id}`, admin.cookie, { title: '2026/27' }, 'PATCH')).status,
    200,
  )
  assert.equal((await post(`/seasons/${sn.id}`, admin.cookie, undefined, 'DELETE')).status, 204)
  assert.equal((await s.api(`${base}/seasons`, { cookie: admin.cookie })).json.data.length, 0)
})

test('preguntas personalizadas: bloques, validación y privacidad de respuestas', async () => {
  const admin = await s.user('Carl'),
    a = await s.user('Dora'),
    b = await s.user('Eli')
  const g = await s.group(admin)
  await g.join(a)
  await g.join(b)
  const base = `/api/groups/${g.id}`
  const questions = [
    { block: 'confirm', title: '¿Vienes en autobús?', options: ['Sí', 'No'] },
    {
      block: 'confirm',
      title: 'Menú',
      options: ['Carne', 'Pescado', 'Vegano'],
      multiselect: true,
      allowNotes: true,
    },
    { block: 'decline', title: '¿Podrías venir al final?', options: ['Sí', 'No'] },
  ]
  const r = await s.api(`${base}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { type: 'performance', title: 'Concierto', startsAt: at('2030-05-01'), questions },
  })
  assert.equal(r.status, 201)
  const evId = r.json.data.ids[0]
  const get = async (c) => (await s.api(`${base}/events/${evId}`, { cookie: c.cookie })).json.data
  const ev = await get(a)
  assert.equal(ev.questions.length, 3)
  const byTitle = (t) => ev.questions.find((q) => q.title === t)

  const put = (c, body) =>
    s.api(`${base}/events/${evId}/rsvp`, { method: 'PUT', cookie: c.cookie, body })
  // respuesta inválida, pregunta de otro bloque, múltiple en pregunta simple
  assert.equal(
    (
      await put(a, {
        forecast: 'confirmed',
        answers: [{ questionId: byTitle('¿Vienes en autobús?').id, answers: ['Quizá'] }],
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await put(a, {
        forecast: 'confirmed',
        answers: [{ questionId: byTitle('¿Podrías venir al final?').id, answers: ['Sí'] }],
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await put(a, {
        forecast: 'confirmed',
        answers: [{ questionId: byTitle('¿Vienes en autobús?').id, answers: ['Sí', 'No'] }],
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await put(a, {
        forecast: 'confirmed',
        answers: [{ questionId: byTitle('¿Vienes en autobús?').id, answers: ['Sí'], note: 'x' }],
      })
    ).status,
    400,
  )

  const ok = await put(a, {
    forecast: 'confirmed',
    answers: [
      { questionId: byTitle('¿Vienes en autobús?').id, answers: ['Sí'] },
      { questionId: byTitle('Menú').id, answers: ['Carne', 'Vegano'], note: 'sin gluten' },
    ],
  })
  assert.equal(ok.status, 200)
  await put(b, {
    forecast: 'declined',
    declineReason: 'Trabajo',
    answers: [{ questionId: byTitle('¿Podrías venir al final?').id, answers: ['No'] }],
  })

  const asAdmin = await get(admin)
  const pa = asAdmin.players.find((p) => p.displayName === 'Dora'),
    pb = asAdmin.players.find((p) => p.displayName === 'Eli')
  assert.equal(pa.answers.length, 2)
  assert.equal(pb.answers[0].answers[0], 'No')
  // un músico solo ve sus propias respuestas
  const asB = await get(b)
  assert.equal(asB.players.find((p) => p.displayName === 'Dora').answers, undefined)
  assert.equal(asB.players.find((p) => p.displayName === 'Eli').answers.length, 1)

  // cambiar de previsión sustituye las respuestas
  await put(a, { forecast: 'declined', declineReason: 'Viaje' })
  assert.equal((await get(admin)).players.find((p) => p.displayName === 'Dora').answers.length, 0)

  const list = (await s.api(`${base}/events`, { cookie: a.cookie })).json.data
  assert.equal(list.find((e) => e.id === evId).questionCount, 3)
})

test('límite de 20 preguntas por bloque y copia en series', async () => {
  const admin = await s.user('Fran')
  const g = await s.group(admin)
  const base = `/api/groups/${g.id}`
  const many = (n) => Array.from({ length: n }, (_, i) => ({ block: 'confirm', title: `P${i}` }))
  assert.equal(
    (
      await s.api(`${base}/events`, {
        method: 'POST',
        cookie: admin.cookie,
        body: { type: 'practice', title: 'E', startsAt: at('2030-01-01'), questions: many(21) },
      })
    ).status,
    400,
  )
  const r = await s.api(`${base}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      type: 'practice',
      title: 'Serie',
      startsAt: at('2030-01-01'),
      repeat: { frequency: 'weekly', until: at('2030-01-22') },
      questions: many(2),
    },
  })
  assert.equal(r.json.data.ids.length, 4)
  for (const id of r.json.data.ids)
    assert.equal(
      (await s.api(`${base}/events/${id}`, { cookie: admin.cookie })).json.data.questions.length,
      2,
    )
})

test('planos: propuesta de pasacalle, actualizar y eliminar', async () => {
  const admin = await s.user('Gala'),
    mus = await s.user('Hugo')
  const g = await s.group(admin)
  await g.join(mus)
  const base = `/api/groups/${g.id}`
  const ev = (
    await s.api(`${base}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'performance', title: 'Desfile', startsAt: at('2030-03-01') },
    })
  ).json.data.ids[0]
  const prop = (
    await s.api(`${base}/events/${ev}/stage-proposal?kind=parade`, { cookie: admin.cookie })
  ).json.data
  assert.equal(prop.kind, 'parade')
  assert.ok(prop.positions.length >= 2)
  const lay = await s.api(`${base}/layouts`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      name: 'Desfile',
      kind: 'parade',
      positions: prop.positions.map((p) => ({ membershipId: p.membershipId, x: p.x, y: p.y })),
    },
  })
  const id = lay.json.data.id
  assert.equal(
    (
      await s.api(`${base}/layouts/${id}`, {
        method: 'PATCH',
        cookie: mus.cookie,
        body: { name: 'x' },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await s.api(`${base}/layouts/${id}`, {
        method: 'PATCH',
        cookie: admin.cookie,
        body: {
          positions: [prop.positions[0]].map((p) => ({
            membershipId: p.membershipId,
            x: 10,
            y: 20,
          })),
        },
      })
    ).status,
    200,
  )
  const got = (await s.api(`${base}/layouts`, { cookie: admin.cookie })).json.data.find(
    (l) => l.id === id,
  )
  assert.equal(got.positions.length, 1)
  assert.equal(got.positions[0].x, 10)
  assert.equal(
    (await s.api(`${base}/layouts/${id}`, { method: 'DELETE', cookie: admin.cookie })).status,
    204,
  )
  assert.equal(
    (await s.api(`${base}/layouts/${id}`, { method: 'DELETE', cookie: admin.cookie })).status,
    404,
  )
})

test('PWA: manifest, service worker e iconos servidos', async () => {
  for (const [path, type] of [
    ['/manifest.webmanifest', null],
    ['/sw.js', null],
    ['/icon-192.png', 'image/png'],
    ['/icon-512.png', 'image/png'],
  ]) {
    const r = await fetch(s.base + path)
    assert.equal(r.status, 200, path)
    if (type) assert.equal(r.headers.get('content-type'), type)
  }
  const m = await (await fetch(s.base + '/manifest.webmanifest')).json()
  assert.equal(m.display, 'standalone')
  const html = await (await fetch(s.base + '/login')).text()
  assert.match(html, /manifest\.webmanifest/)
})
