import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { rmSync } from 'node:fs'

const PORT = 3911
const base = `http://localhost:${PORT}`
let server

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(base + path, {
    method,
    redirect: 'manual',
    headers: { 'content-type': 'application/json', ...(cookie ? { cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  })
  const json = await res.json().catch(() => ({}))
  return { status: res.status, json, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}

before(async () => {
  rmSync('./data/test.db', { force: true })
  server = spawn('node', ['.output/server/index.mjs'], {
    env: { ...process.env, PORT: String(PORT), LEGATO_DB: './data/test.db' },
    stdio: 'ignore',
  })
  for (let i = 0; i < 50; i++) {
    try {
      await fetch(base + '/api/instruments')
      return
    } catch {
      await new Promise((r) => setTimeout(r, 200))
    }
  }
  throw new Error('server did not start')
})
after(() => server?.kill())

test('flujo MVP: grupo, serie semanal, RSVP con motivo, permisos y asistencia', async () => {
  const admin = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Ana', email: 'ana@x.es', password: 'password1', acceptTerms: true },
  })
  assert.equal(admin.status, 200)
  const g = await api('/api/groups', {
    method: 'POST',
    cookie: admin.cookie,
    body: { displayName: 'Banda Demo' },
  })
  const gid = g.json.data.id

  const mus = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Luis', email: 'luis@x.es', password: 'password1', acceptTerms: true },
  })
  await api('/api/groups/join', {
    method: 'POST',
    cookie: mus.cookie,
    body: { code: g.json.data.inviteCode },
  })

  const series = await api(`/api/groups/${gid}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      type: 'practice',
      title: 'Ensayo',
      startsAt: '2026-09-01T20:00:00',
      repeat: { frequency: 'weekly', until: '2026-11-17T23:00:00' },
    },
  })
  assert.equal(series.status, 201)
  assert.equal(series.json.data.ids.length, 12)

  const forbidden = await api(`/api/groups/${gid}/events`, {
    method: 'POST',
    cookie: mus.cookie,
    body: { type: 'practice', title: 'x', startsAt: '2026-09-01T20:00:00' },
  })
  assert.equal(forbidden.status, 403)

  const eid = series.json.data.ids[0]
  const noReason = await api(`/api/groups/${gid}/events/${eid}/rsvp`, {
    method: 'PUT',
    cookie: mus.cookie,
    body: { forecast: 'declined' },
  })
  assert.equal(noReason.status, 400)
  const ok = await api(`/api/groups/${gid}/events/${eid}/rsvp`, {
    method: 'PUT',
    cookie: mus.cookie,
    body: { forecast: 'declined', declineReason: 'trabajo' },
  })
  assert.equal(ok.status, 200)

  const detail = await api(`/api/groups/${gid}/events/${eid}`, { cookie: admin.cookie })
  const luis = detail.json.data.players.find((p) => p.displayName === 'Luis')
  assert.equal(luis.declineReason, 'trabajo')

  const att = await api(`/api/groups/${gid}/events/${eid}/attendance`, {
    method: 'PUT',
    cookie: admin.cookie,
    body: { membershipId: luis.id, attended: true },
  })
  assert.equal(att.status, 200)

  const outsider = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Eva', email: 'eva@x.es', password: 'password1', acceptTerms: true },
  })
  assert.equal((await api(`/api/groups/${gid}/events`, { cookie: outsider.cookie })).status, 403)
  assert.equal((await api(`/api/groups/${gid}/events`)).status, 401)
})

test('fase 2: check-in QR/geo, estadísticas, plantillas y encuestas', async () => {
  const admin = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Marta', email: 'marta@x.es', password: 'password1', acceptTerms: true },
  })
  const g = await api('/api/groups', {
    method: 'POST',
    cookie: admin.cookie,
    body: { displayName: 'Coro Demo' },
  })
  const gid = g.json.data.id
  const mus = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Pau', email: 'pau@x.es', password: 'password1', acceptTerms: true },
  })
  await api('/api/groups/join', {
    method: 'POST',
    cookie: mus.cookie,
    body: { code: g.json.data.inviteCode },
  })
  const members = (await api(`/api/groups/${gid}/members`, { cookie: admin.cookie })).json.data
  const pau = members.find((m) => m.displayName === 'Pau')

  const tpl = await api(`/api/groups/${gid}/templates`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { name: 'Solo Pau', memberIds: [pau.id] },
  })
  assert.equal(tpl.status, 201)

  const now = new Intl.DateTimeFormat('sv-SE', {
    timeZone: 'Europe/Madrid',
    dateStyle: 'short',
    timeStyle: 'medium',
  })
    .format(new Date())
    .replace(' ', 'T')
  const ev = await api(`/api/groups/${gid}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      type: 'performance',
      title: 'Concierto',
      startsAt: now,
      location: { lat: 39.47, lng: -0.376 },
      templateId: tpl.json.data.id,
    },
  })
  const eid = ev.json.data.ids[0]
  assert.equal(
    (await api(`/api/groups/${gid}/events/${eid}`, { cookie: admin.cookie })).json.data.players
      .length,
    1,
  )

  assert.equal(
    (await api(`/api/groups/${gid}/events/${eid}/qr`, { cookie: mus.cookie })).status,
    403,
  )
  const { token } = (await api(`/api/groups/${gid}/events/${eid}/qr`, { cookie: admin.cookie }))
    .json.data

  const url = `/api/groups/${gid}/events/${eid}/checkin`
  assert.equal(
    (
      await api(url, {
        method: 'POST',
        cookie: mus.cookie,
        body: { via: 'QR', token: 'x'.repeat(10) },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await api(url, {
        method: 'POST',
        cookie: mus.cookie,
        body: { via: 'GeoLoc', lat: 40.4, lng: -3.7 },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await api(url, {
        method: 'POST',
        cookie: mus.cookie,
        body: { via: 'GeoLoc', lat: 39.4701, lng: -0.3761 },
      })
    ).status,
    200,
  )
  assert.equal(
    (await api(url, { method: 'POST', cookie: mus.cookie, body: { via: 'QR', token } })).status,
    200,
  )

  const stats = (await api(`/api/groups/${gid}/attendance`, { cookie: admin.cookie })).json.data
  assert.equal(stats.members[0].attended, 1)
  assert.equal(stats.overall.attendanceRate, 100)
  const own = (await api(`/api/groups/${gid}/attendance`, { cookie: mus.cookie })).json.data
  assert.equal(own.members.length, 1)

  const survey = await api(`/api/groups/${gid}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'survey', title: 'Cena', options: ['Sí', 'No'] },
  })
  assert.equal(survey.status, 201)
  assert.equal(
    (
      await api(`/api/groups/${gid}/communications`, {
        method: 'POST',
        cookie: admin.cookie,
        body: { format: 'survey', title: 'x', options: ['a'] },
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await api(`/api/groups/${gid}/communications`, {
        method: 'POST',
        cookie: mus.cookie,
        body: { format: 'post', title: 'x' },
      })
    ).status,
    403,
  )
  const cid = survey.json.data.id
  assert.equal(
    (
      await api(`/api/groups/${gid}/communications/${cid}/vote`, {
        method: 'PUT',
        cookie: mus.cookie,
        body: { optionIdx: 1 },
      })
    ).status,
    200,
  )
  const list = (await api(`/api/groups/${gid}/communications`, { cookie: mus.cookie })).json.data
  assert.deepEqual(list[0].counts, [0, 1])
  assert.equal(list[0].myVote, 1)

  // Fase 3: pagos generados por asistencia, inventario, vacantes y plano
  const pay = await api(`/api/groups/${gid}/events/${eid}/payments`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { amount: 30 },
  })
  assert.equal(pay.json.data.created, 1)
  assert.equal(
    (
      await api(`/api/groups/${gid}/events/${eid}/payments`, {
        method: 'POST',
        cookie: admin.cookie,
        body: { amount: 30 },
      })
    ).json.data.created,
    0,
  )
  assert.equal(
    (
      await api(`/api/groups/${gid}/events/${eid}/payments`, {
        method: 'POST',
        cookie: mus.cookie,
        body: { amount: 30 },
      })
    ).status,
    403,
  )
  const mine = (await api(`/api/groups/${gid}/payments`, { cookie: mus.cookie })).json.data
  assert.equal(mine.length, 1)
  assert.equal(
    (await api(`/api/groups/${gid}/payments/summary`, { cookie: mus.cookie })).status,
    403,
  )
  await api(`/api/groups/${gid}/payments/${mine[0].id}`, {
    method: 'PATCH',
    cookie: admin.cookie,
    body: { status: 'paid', method: 'cash' },
  })
  const sum = (await api(`/api/groups/${gid}/payments/summary`, { cookie: admin.cookie })).json.data
  assert.equal(sum.EUR.expense.paid, 30)
  assert.equal(sum.EUR.balance, -30)

  const item = await api(`/api/groups/${gid}/inventory`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { category: 'Instrumentos', name: 'Clarinete Sib' },
  })
  assert.equal(item.status, 201)
  assert.equal(
    (await api(`/api/groups/${gid}/inventory`, { cookie: mus.cookie })).json.data.length,
    0,
  )
  await api(`/api/groups/${gid}/inventory/${item.json.data.id}/assign`, {
    method: 'PUT',
    cookie: admin.cookie,
    body: { membershipId: pau.id },
  })
  const inv = (await api(`/api/groups/${gid}/inventory`, { cookie: mus.cookie })).json.data
  assert.equal(inv[0].status, 'assigned')

  const offer = await api(`/api/groups/${gid}/offers`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { title: 'Busco trompeta', instrumentId: 'trompeta' },
  })
  const guest = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Sol', email: 'sol@x.es', password: 'password1', acceptTerms: true },
  })
  assert.equal(
    (await api('/api/offers?instrumentId=trompeta', { cookie: guest.cookie })).json.data.length,
    1,
  )
  assert.equal(
    (
      await api(`/api/offers/${offer.json.data.id}/apply`, {
        method: 'POST',
        cookie: guest.cookie,
        body: { message: 'Hola' },
      })
    ).status,
    201,
  )
  assert.equal(
    (
      await api(`/api/offers/${offer.json.data.id}/apply`, {
        method: 'POST',
        cookie: guest.cookie,
        body: {},
      })
    ).status,
    409,
  )
  const apps = (
    await api(`/api/groups/${gid}/offers/${offer.json.data.id}/applications`, {
      cookie: admin.cookie,
    })
  ).json.data
  assert.equal(apps.length, 1)
  assert.equal(
    (
      await api(`/api/groups/${gid}/offers/${offer.json.data.id}/applications/${apps[0].id}`, {
        method: 'PATCH',
        cookie: admin.cookie,
        body: { status: 'selected' },
      })
    ).status,
    200,
  )
  assert.equal((await api(`/api/groups/${gid}/offers`, { cookie: mus.cookie })).status, 403)

  const prop = (
    await api(`/api/groups/${gid}/events/${eid}/stage-proposal`, { cookie: admin.cookie })
  ).json.data
  assert.equal(prop.positions.length, 1)
  const lay = await api(`/api/groups/${gid}/layouts`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      name: 'Base',
      kind: 'auditorium',
      positions: prop.positions.map((p) => ({ membershipId: p.membershipId, x: p.x, y: p.y })),
    },
  })
  assert.equal(lay.status, 201)
  assert.equal(
    (await api(`/api/groups/${gid}/layouts`, { cookie: mus.cookie })).json.data[0].positions.length,
    1,
  )
})

test('fase 4: API v1 con claves, paginaci�n, idempotencia, dryRun y MCP', async () => {
  const admin = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Ines', email: 'ines@x.es', password: 'password1', acceptTerms: true },
  })
  const gid = (
    await api('/api/groups', {
      method: 'POST',
      cookie: admin.cookie,
      body: { displayName: 'Orquesta API' },
    })
  ).json.data.id
  const rk = (
    await api('/api/account/api-keys', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'r', scope: 'read' },
    })
  ).json.data
  const wk = (
    await api('/api/account/api-keys', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'w', scope: 'write' },
    })
  ).json.data
  const v1 = (path, key, opts = {}) =>
    fetch(base + '/api/v1' + path, {
      method: opts.method ?? 'GET',
      headers: {
        'content-type': 'application/json',
        ...(key ? { 'x-api-key': key } : {}),
        ...(opts.headers ?? {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    }).then(async (r) => ({ status: r.status, json: await r.json(), headers: r.headers }))

  const anon = await v1('/me/groups')
  assert.equal(anon.status, 401)
  assert.ok(anon.json.requestId)
  assert.equal((await v1('/health')).status, 200)
  assert.equal((await v1('/openapi.json')).json.openapi, '3.1.0')
  assert.equal((await v1('/me/groups', rk.key)).json.data.length, 1)

  const body = {
    type: 'practice',
    title: 'Ensayo',
    startsAt: '2026-09-01T20:00:00',
    repeat: { frequency: 'weekly', until: '2026-11-17T23:00:00' },
  }
  assert.equal((await v1(`/groups/${gid}/events`, rk.key, { method: 'POST', body })).status, 403)
  const dry = await v1(`/groups/${gid}/events?dryRun=true`, wk.key, { method: 'POST', body })
  assert.equal(dry.json.data.preview.count, 12)
  assert.equal((await v1(`/groups/${gid}/events`, rk.key)).json.data.length, 0)

  const h = { 'idempotency-key': 'abc-123' }
  const first = await v1(`/groups/${gid}/events`, wk.key, { method: 'POST', body, headers: h })
  const second = await v1(`/groups/${gid}/events`, wk.key, { method: 'POST', body, headers: h })
  assert.equal(first.status, 201)
  assert.deepEqual(second.json, first.json)
  assert.equal(second.headers.get('idempotent-replayed'), 'true')

  const p1 = await v1(`/groups/${gid}/events?limit=5`, rk.key)
  assert.equal(p1.json.data.length, 5)
  assert.equal(p1.json.pagination.hasMore, true)
  const p2 = await v1(
    `/groups/${gid}/events?limit=100&cursor=${p1.json.pagination.nextCursor}`,
    rk.key,
  )
  assert.equal(p2.json.data.length, 7)
  assert.equal(p2.json.pagination.hasMore, false)
  assert.equal(
    (await v1(`/groups/${gid}/events?startDate=2020-01-01&endDate=2026-01-01`, rk.key)).status,
    400,
  )

  await api(`/api/account/api-keys/${rk.id}`, { method: 'DELETE', cookie: admin.cookie })
  assert.equal((await v1('/me/groups', rk.key)).status, 401)

  const mcp = (key, payload) =>
    fetch(base + '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
    }).then((r) => r.json())
  const list = await mcp(wk.key, { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.ok(list.result.tools.some((t) => t.name === 'create_group_event'))
  const call = await mcp(wk.key, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'list_my_groups', arguments: {} },
  })
  assert.equal(JSON.parse(call.result.content[0].text).data.length, 1)
  const rk2 = (
    await api('/api/account/api-keys', {
      method: 'POST',
      cookie: admin.cookie,
      body: { name: 'r2' },
    })
  ).json.data
  const ro = await mcp(rk2.key, { jsonrpc: '2.0', id: 3, method: 'tools/list' })
  assert.ok(!ro.result.tools.some((t) => t.write || t.name === 'create_group_event'))
})

test('fase 4b: OAuth 2.1 con PKCE, registro dinamico y refresh rotatorio', async () => {
  const { createHash, randomBytes } = await import('node:crypto')
  const u = await api('/api/auth/register', {
    method: 'POST',
    body: { name: 'Oli', email: 'oli@x.es', password: 'password1', acceptTerms: true },
  })
  const meta = await (await fetch(base + '/.well-known/oauth-authorization-server')).json()
  assert.deepEqual(meta.code_challenge_methods_supported, ['S256'])
  assert.ok(
    (await (await fetch(base + '/.well-known/oauth-protected-resource')).json()).resource.endsWith(
      '/mcp',
    ),
  )

  const noAuth = await fetch(base + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"jsonrpc":"2.0","id":1,"method":"ping"}',
  })
  assert.equal(noAuth.status, 401)
  assert.match(noAuth.headers.get('www-authenticate'), /resource_metadata=/)

  const redirect = 'http://localhost:9999/cb'
  const bad = await fetch(base + '/oauth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ redirect_uris: ['http://evil.com/cb'] }),
  })
  assert.equal(bad.status, 400)
  const reg = await (
    await fetch(base + '/oauth/register', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ client_name: 'Claude', redirect_uris: [redirect] }),
    })
  ).json()

  const verifier = randomBytes(32).toString('base64url')
  const challenge = createHash('sha256').update(verifier).digest('base64url')
  const consent = (body) =>
    api('/api/oauth/consent', {
      method: 'POST',
      cookie: u.cookie,
      body: {
        client_id: reg.client_id,
        redirect_uri: redirect,
        code_challenge: challenge,
        state: 'xyz',
        ...body,
      },
    })
  const denied = await consent({ approve: false })
  assert.match(denied.json.redirect, /error=access_denied/)
  const ok = await consent({ approve: true, scope: 'public-api:read public-api:write' })
  const cb = new URL(ok.json.redirect)
  assert.equal(cb.searchParams.get('state'), 'xyz')
  const code = cb.searchParams.get('code')

  const token = (params) =>
    fetch(base + '/oauth/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ client_id: reg.client_id, ...params }),
    }).then(async (r) => ({ status: r.status, json: await r.json() }))
  assert.equal(
    (
      await token({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: 'x'.repeat(50),
      })
    ).status,
    400,
  )
  assert.equal(
    (
      await token({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: verifier,
      })
    ).status,
    400,
  ) // el c�digo ya se consumi�
  const code2 = new URL((await consent({ approve: true })).json.redirect).searchParams.get('code')
  const t = await token({
    grant_type: 'authorization_code',
    code: code2,
    redirect_uri: redirect,
    code_verifier: verifier,
  })
  assert.equal(t.status, 200)
  assert.equal(t.json.scope, 'public-api:read')

  const mcp = (key, payload) =>
    fetch(base + '/mcp', {
      method: 'POST',
      headers: { 'content-type': 'application/json', authorization: `Bearer ${key}` },
      body: JSON.stringify(payload),
    }).then((r) => r.json())
  const list = await mcp(t.json.access_token, { jsonrpc: '2.0', id: 1, method: 'tools/list' })
  assert.ok(!list.result.tools.some((x) => x.write))
  const call = await mcp(t.json.access_token, {
    jsonrpc: '2.0',
    id: 2,
    method: 'tools/call',
    params: { name: 'list_my_groups', arguments: {} },
  })
  assert.ok(Array.isArray(JSON.parse(call.result.content[0].text).data))

  const r2 = await token({ grant_type: 'refresh_token', refresh_token: t.json.refresh_token })
  assert.equal(r2.status, 200)
  assert.equal(
    (
      await fetch(base + '/api/v1/me/groups', {
        headers: { authorization: `Bearer ${t.json.access_token}` },
      })
    ).status,
    401,
  )
  assert.equal(
    (
      await fetch(base + '/api/v1/me/groups', {
        headers: { authorization: `Bearer ${r2.json.access_token}` },
      })
    ).status,
    200,
  )
  assert.equal(
    (await token({ grant_type: 'refresh_token', refresh_token: t.json.refresh_token })).status,
    400,
  ) // reutilizaci�n
  assert.equal(
    (
      await fetch(base + '/api/v1/me/groups', {
        headers: { authorization: `Bearer ${r2.json.access_token}` },
      })
    ).status,
    401,
  ) // cadena revocada
})
