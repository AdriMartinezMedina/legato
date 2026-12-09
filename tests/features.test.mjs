import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { createHash, randomBytes } from 'node:crypto'
import { startServer } from './helpers.mjs'

let s
const SECRET = 's3cret-cron'
before(async () => {
  s = await startServer({
    port: 3922,
    name: 'features',
    env: { LEGATO_CRON_SECRET: SECRET, LEGATO_MAIL_TRANSPORT: 'log', LEGATO_RATE_LIMIT: '1000' },
  })
})
after(() => s?.stop())

const runJobs = () =>
  s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': SECRET } })
const notes = (u, q = '') =>
  s.api('/api/notifications' + q, { cookie: u.cookie }).then((r) => r.json)

test('notificaciones: eventos, cancelaciones, comunicados, lectura y opt-out de email', async () => {
  const admin = await s.user('Ana'),
    luis = await s.user('Luis'),
    eva = await s.user('Eva')
  const g = await s.group(admin)
  await g.join(luis)
  await g.join(eva)
  await s.api(`/api/groups/${g.id}/members`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { displayName: 'Sin cuenta' },
  })
  await runJobs() // salen los emails de verificación del registro

  await s.api('/api/account/preferences', {
    method: 'PUT',
    cookie: eva.cookie,
    body: { notifyEmail: false },
  })
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: eva.cookie })).json.data.notifyEmail,
    false,
  )

  const created = await s.api(`/api/groups/${g.id}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { type: 'practice', title: 'Ensayo general', startsAt: '2030-03-01T20:00:00' },
  })
  const eid = created.json.data.ids[0]
  assert.equal((await notes(luis)).unread, 1)
  assert.equal((await notes(luis)).data[0].type, 'event_created')
  assert.equal((await notes(admin)).unread, 0) // el autor no se notifica a sí mismo

  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Aviso importante', body: 'Hola' },
  })
  await s.api(`/api/groups/${g.id}/events/${eid}`, { method: 'DELETE', cookie: admin.cookie })
  const list = await notes(luis)
  assert.deepEqual(list.data.map((n) => n.type).sort(), [
    'event_cancelled',
    'event_created',
    'post',
  ])
  assert.equal(list.unread, 3)

  // solo el propio usuario puede marcar como leídas sus notificaciones
  const one = list.data[0].id
  assert.equal(
    (
      await s.api('/api/notifications/read', {
        method: 'POST',
        cookie: eva.cookie,
        body: { ids: [one] },
      })
    ).json.data.updated,
    0,
  )
  assert.equal(
    (
      await s.api('/api/notifications/read', {
        method: 'POST',
        cookie: luis.cookie,
        body: { ids: [one] },
      })
    ).json.data.updated,
    1,
  )
  assert.equal((await notes(luis, '?unread=true')).data.length, 2)
  assert.equal(
    (await s.api('/api/notifications/read', { method: 'POST', cookie: luis.cookie, body: {} })).json
      .data.updated,
    2,
  )
  assert.equal((await notes(luis)).unread, 0)

  // emails: Luis y Admin... (Ana no recibe), Eva optó por no recibir
  const sent = (await runJobs()).json.data
  assert.equal(sent.emails, 3) // 3 avisos a Luis; ninguno a Eva ni al autor
  assert.equal((await runJobs()).json.data.emails, 0) // no se reenvía
  assert.ok((await notes(eva)).unread >= 3) // Eva sí tiene los avisos en la app
})

test('recordatorios: una sola vez, solo a quien no ha respondido y a confirmados próximos', async () => {
  const admin = await s.user('Rec'),
    a = await s.user('Pendiente'),
    b = await s.user('Confirma'),
    c = await s.user('Rechaza')
  const g = await s.group(admin)
  await g.join(a)
  await g.join(b)
  await g.join(c)
  const soon = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'performance', title: 'Concierto hoy', startsAt: s.madridIn(1) },
    })
  ).json.data.ids[0]
  const far = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'Lejano', startsAt: s.madridIn(72) },
    })
  ).json.data.ids[0]
  const past = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'Pasado', startsAt: s.madridIn(-5) },
    })
  ).json.data.ids[0]
  await s.api(`/api/groups/${g.id}/events/${soon}/rsvp`, {
    method: 'PUT',
    cookie: b.cookie,
    body: { forecast: 'confirmed' },
  })
  await s.api(`/api/groups/${g.id}/events/${soon}/rsvp`, {
    method: 'PUT',
    cookie: c.cookie,
    body: { forecast: 'declined', declineReason: 'trabajo' },
  })

  const first = (await runJobs()).json.data
  const types = async (u) =>
    (await notes(u)).data.filter((n) => n.type === 'reminder').map((n) => n.title)
  assert.deepEqual(await types(a), ['Confirma tu asistencia: Concierto hoy'])
  assert.deepEqual(await types(b), ['Hoy: Concierto hoy'])
  assert.deepEqual(await types(c), [])
  assert.deepEqual(await types(admin), ['Confirma tu asistencia: Concierto hoy']) // el admin también está convocado y sin responder
  assert.equal(first.reminders, 3)
  assert.equal((await runJobs()).json.data.reminders, 0)
  void far
  void past
  // los eventos cancelados no generan recordatorios
  const cancelled = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'Cancelado', startsAt: s.madridIn(3) },
    })
  ).json.data.ids[0]
  await s.api(`/api/groups/${g.id}/events/${cancelled}`, { method: 'DELETE', cookie: admin.cookie })
  const extra = (await runJobs()).json.data.reminders
  assert.equal(extra, 0)
})

test('partituras PDF por instrumento', async () => {
  const admin = await s.user('Dir'),
    clar = await s.user('Clari'),
    trom = await s.user('Trom'),
    outsider = await s.user('Fuera')
  const g = await s.group(admin)
  await g.join(clar, 'clarinete')
  await g.join(trom, 'trombon')
  const piece = (
    await s.api(`/api/groups/${g.id}/repertoire`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { title: 'Marcha' },
    })
  ).json.data.id
  const url = `${s.base}/api/groups/${g.id}/repertoire/${piece}/scores`
  const pdf = (text) => new Blob([`%PDF-1.4\n${text}\n%%EOF`], { type: 'application/pdf' })
  const upload = (cookie, blob, name = 'marcha.pdf', instrumentId, u = url) => {
    const f = new FormData()
    if (blob) f.append('file', blob, name)
    if (instrumentId) f.append('instrumentId', instrumentId)
    return fetch(u, { method: 'POST', headers: { cookie }, body: f }).then(async (r) => ({
      status: r.status,
      json: await r.json().catch(() => ({})),
    }))
  }

  assert.equal((await upload(clar.cookie, pdf('x'))).status, 403)
  assert.equal(
    (
      await upload(
        admin.cookie,
        new Blob(['no soy un pdf'], { type: 'application/pdf' }),
        'fake.pdf',
      )
    ).status,
    415,
  )
  assert.equal((await upload(admin.cookie, null)).status, 400)
  assert.equal((await upload(admin.cookie, pdf('x'), 'a.pdf', 'instrumento-raro')).status, 400)
  assert.equal(
    (
      await upload(
        admin.cookie,
        pdf('x'),
        'a.pdf',
        undefined,
        `${s.base}/api/groups/${g.id}/repertoire/no-existe/scores`,
      )
    ).status,
    404,
  )
  assert.equal(
    (await upload(admin.cookie, new Blob(['%PDF-' + 'x'.repeat(11 * 1024 * 1024)]), 'grande.pdf'))
      .status,
    413,
  )

  const general = (await upload(admin.cookie, pdf('general'), '../../etc/passwd.pdf')).json.data
  assert.equal(general.filename, 'passwd.pdf') // sin rutas
  const clarScore = (await upload(admin.cookie, pdf('clarinete'), 'clarinete.pdf', 'clarinete'))
    .json.data
  const tromScore = (await upload(admin.cookie, pdf('trombon'), 'trombon.pdf', 'trombon')).json.data

  const names = async (u) =>
    (await s.api(`/api/groups/${g.id}/repertoire/${piece}/scores`, { cookie: u.cookie })).json.data
      .map((x) => x.filename)
      .sort()
  assert.deepEqual(await names(admin), ['clarinete.pdf', 'passwd.pdf', 'trombon.pdf'])
  assert.deepEqual(await names(clar), ['clarinete.pdf', 'passwd.pdf'])
  assert.deepEqual(await names(trom), ['passwd.pdf', 'trombon.pdf'])
  assert.equal(
    (await s.api(`/api/groups/${g.id}/repertoire/${piece}/scores`, { cookie: outsider.cookie }))
      .status,
    403,
  )

  const dl = (id) => fetch(`${url}/${id}`, { headers: { cookie: clar.cookie } })
  const ok = await dl(clarScore.id)
  assert.equal(ok.status, 200)
  assert.equal(ok.headers.get('content-type'), 'application/pdf')
  assert.match(ok.headers.get('content-disposition'), /attachment/)
  assert.match(await ok.text(), /^%PDF-1\.4\nclarinete/)
  assert.equal((await dl(tromScore.id)).status, 404) // la particella de otro instrumento no se descarga
  assert.equal(
    (await fetch(`${url}/${clarScore.id}`, { headers: { cookie: outsider.cookie } })).status,
    403,
  )
  assert.equal((await fetch(`${url}/${clarScore.id}`)).status, 401)

  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/repertoire/${piece}/scores/${clarScore.id}`, {
        method: 'DELETE',
        cookie: clar.cookie,
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/repertoire/${piece}/scores/${clarScore.id}`, {
        method: 'DELETE',
        cookie: admin.cookie,
      })
    ).status,
    200,
  )
  assert.equal((await dl(clarScore.id)).status, 404)
})

test('OAuth: listar y revocar concesiones corta el acceso', async () => {
  const u = await s.user('Grant'),
    other = await s.user('Otro')
  const redirect = 'http://localhost:7777/cb'
  const post = (path, body, json = true) =>
    fetch(s.base + path, {
      method: 'POST',
      headers: { 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' },
      body: json ? JSON.stringify(body) : new URLSearchParams(body),
    })
  const reg = await (
    await post('/oauth/register', { client_name: 'Asistente', redirect_uris: [redirect] })
  ).json()
  const verifier = randomBytes(32).toString('base64url')
  const consent = (
    await s.api('/api/oauth/consent', {
      method: 'POST',
      cookie: u.cookie,
      body: {
        client_id: reg.client_id,
        redirect_uri: redirect,
        code_challenge: createHash('sha256').update(verifier).digest('base64url'),
        approve: true,
      },
    })
  ).json
  const code = new URL(consent.redirect).searchParams.get('code')
  const tok = await (
    await post(
      '/oauth/token',
      {
        grant_type: 'authorization_code',
        client_id: reg.client_id,
        code,
        redirect_uri: redirect,
        code_verifier: verifier,
      },
      false,
    )
  ).json()
  const authz = { authorization: `Bearer ${tok.access_token}` }
  assert.equal((await s.api('/api/v1/me/groups', { headers: authz })).status, 200)

  const grants = (await s.api('/api/account/oauth-grants', { cookie: u.cookie })).json.data
  assert.equal(grants.length, 1)
  assert.equal(grants[0].name, 'Asistente')
  assert.equal(
    (await s.api('/api/account/oauth-grants', { cookie: other.cookie })).json.data.length,
    0,
  )
  assert.equal(
    (
      await s.api(`/api/account/oauth-grants/${reg.client_id}`, {
        method: 'DELETE',
        cookie: other.cookie,
      })
    ).status,
    404,
  )

  assert.equal(
    (
      await s.api(`/api/account/oauth-grants/${reg.client_id}`, {
        method: 'DELETE',
        cookie: u.cookie,
      })
    ).status,
    200,
  )
  assert.equal((await s.api('/api/v1/me/groups', { headers: authz })).status, 401)
  assert.equal(
    (
      await post(
        '/oauth/token',
        { grant_type: 'refresh_token', client_id: reg.client_id, refresh_token: tok.refresh_token },
        false,
      )
    ).status,
    400,
  )
  assert.equal((await s.api('/api/account/oauth-grants', { cookie: u.cookie })).json.data.length, 0)
})

test('feed iCal personal', async () => {
  const admin = await s.user('Cal'),
    mus = await s.user('Musi')
  const g = await s.group(admin)
  await g.join(mus)
  await s.api(`/api/groups/${g.id}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      type: 'performance',
      title: 'Concierto, de "gala"',
      startsAt: '2030-05-05T20:00:00',
      locality: 'Valencia',
    },
  })
  const declined = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'Rechazado', startsAt: '2030-05-06T20:00:00' },
    })
  ).json.data.ids[0]
  await s.api(`/api/groups/${g.id}/events/${declined}/rsvp`, {
    method: 'PUT',
    cookie: mus.cookie,
    body: { forecast: 'declined', declineReason: 'trabajo' },
  })

  assert.equal((await s.api('/calendar/' + 'a'.repeat(48) + '.ics')).status, 404)
  const token = (await s.api('/api/account/ical-token', { method: 'POST', cookie: mus.cookie }))
    .json.data.icalToken
  const res = await fetch(`${s.base}/calendar/${token}.ics`)
  assert.equal(res.status, 200)
  assert.match(res.headers.get('content-type'), /text\/calendar/)
  const ics = await res.text()
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/)
  assert.match(ics, /SUMMARY:Concierto\\, de "gala" \(Grupo\)/)
  assert.match(ics, /DTSTART;TZID=Europe\/Madrid:20300505T200000/)
  assert.match(ics, /LOCATION:Valencia/)
  assert.ok(!ics.includes('Rechazado'))
  // regenerar invalida el enlace anterior; el feed de otro usuario no se mezcla
  const token2 = (await s.api('/api/account/ical-token', { method: 'POST', cookie: mus.cookie }))
    .json.data.icalToken
  assert.equal((await fetch(`${s.base}/calendar/${token}.ics`)).status, 404)
  assert.equal((await fetch(`${s.base}/calendar/${token2}`)).status, 200)
  const adminToken = (
    await s.api('/api/account/ical-token', { method: 'POST', cookie: admin.cookie })
  ).json.data.icalToken
  assert.ok(
    (await (await fetch(`${s.base}/calendar/${adminToken}.ics`)).text()).includes('Rechazado'),
  )
})

test('API v1 ampliada y MCP: asistencia, inventario, comunicaciones y vacantes', async () => {
  const admin = await s.user('Api'),
    mus = await s.user('Mu')
  const g = await s.group(admin)
  await g.join(mus)
  await s.api(`/api/groups/${g.id}/inventory`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { category: 'Instrumentos', name: 'Tuba' },
  })
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Hola' },
  })
  await s.api(`/api/groups/${g.id}/offers`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { title: 'Busco tuba' },
  })
  const ak = (
    await s.api('/api/account/api-keys', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'a', scope: 'read' },
    })
  ).json.data.key
  const mk = (
    await s.api('/api/account/api-keys', {
      method: 'POST',
      cookie: mus.cookie,
      body: { name: 'm', scope: 'read' },
    })
  ).json.data.key
  const v1 = (p, key) => s.api('/api/v1' + p, { headers: { 'x-api-key': key } })

  assert.equal((await v1(`/groups/${g.id}/inventory`, ak)).json.data.length, 1)
  assert.equal((await v1(`/groups/${g.id}/communications`, ak)).json.data.length, 1)
  assert.equal((await v1(`/groups/${g.id}/offers`, ak)).json.data.length, 1)
  assert.equal((await v1(`/groups/${g.id}/attendance`, ak)).status, 200)
  // los mismos permisos que en la web: el músico raso no ve vacantes ni el inventario completo
  assert.equal((await v1(`/groups/${g.id}/offers`, mk)).status, 403)
  assert.equal((await v1(`/groups/${g.id}/inventory`, mk)).json.data.length, 0)
  assert.equal((await v1(`/groups/${g.id}/communications`, mk)).json.data.length, 1)

  const call = (key, name, args) =>
    fetch(s.base + '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: 1,
        method: 'tools/call',
        params: { name, arguments: args },
      }),
    }).then((r) => r.json())
  const tools = await fetch(s.base + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${ak}` },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
  }).then((r) => r.json())
  for (const n of ['get_attendance_stats', 'list_inventory', 'list_communications', 'list_offers'])
    assert.ok(
      tools.result.tools.some((t) => t.name === n),
      n,
    )
  assert.equal(
    JSON.parse((await call(ak, 'list_inventory', { groupId: g.id })).result.content[0].text).data
      .length,
    1,
  )
  const denied = await call(mk, 'list_offers', { groupId: g.id })
  assert.equal(denied.result.isError, true)
  const spec = (await s.api('/api/v1/openapi.json')).json
  for (const p of [
    '/groups/{id}/attendance',
    '/groups/{id}/inventory',
    '/groups/{id}/communications',
    '/groups/{id}/offers',
  ])
    assert.ok(spec.paths[p], p)
})

test('límite de peticiones de la API devuelve 429 con Retry-After', async () => {
  const limited = await startServer({
    port: 3923,
    name: 'ratelimit',
    env: { LEGATO_RATE_LIMIT: '5' },
  })
  try {
    const u = await limited.user('Rl')
    const key = (
      await limited.api('/api/account/api-keys', {
        method: 'POST',
        cookie: u.cookie,
        body: { name: 'k', scope: 'read' },
      })
    ).json.data.key
    const codes = []
    for (let i = 0; i < 7; i++)
      codes.push((await limited.api('/api/v1/me/groups', { headers: { 'x-api-key': key } })).status)
    assert.deepEqual(codes, [200, 200, 200, 200, 200, 429, 429])
    const r = await limited.api('/api/v1/me/groups', { headers: { 'x-api-key': key } })
    assert.ok(Number(r.headers.get('retry-after')) > 0)
    assert.equal((await limited.api('/api/v1/health')).status, 200) // la sonda de salud no cuenta
  } finally {
    limited.stop()
  }
})
