import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { startServer } from './helpers.mjs'

let s
before(async () => {
  s = await startServer({
    port: 3921,
    name: 'security',
    env: { LEGATO_LOGIN_LIMIT: '4', LEGATO_SECURE_COOKIES: '1', LEGATO_RATE_LIMIT: '1000' },
  })
})
after(() => s?.stop())

test('todas las rutas internas exigen sesión', async () => {
  const admin = await s.user('Ana')
  const g = await s.group(admin)
  const ev = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'E', startsAt: '2030-01-01T20:00:00' },
    })
  ).json.data.ids[0]
  const gets = [
    '',
    '/events',
    `/events/${ev}`,
    '/members',
    '/repertoire',
    '/communications',
    '/attendance',
    '/payments',
    '/payments/summary',
    '/inventory',
    '/offers',
    '/templates',
    '/layouts',
    `/events/${ev}/qr`,
    `/events/${ev}/stage-proposal`,
  ]
  for (const p of gets)
    assert.equal((await s.api(`/api/groups/${g.id}${p}`)).status, 401, `GET ${p}`)
  for (const p of [
    '/api/groups',
    '/api/account/api-keys',
    '/api/account/oauth-grants',
    '/api/account/preferences',
    '/api/notifications',
    '/api/offers',
  ])
    assert.equal((await s.api(p)).status, 401, p)
  for (const p of [
    '/events',
    '/payments',
    '/inventory',
    '/communications',
    '/repertoire',
    '/templates',
    '/layouts',
    '/offers',
  ])
    assert.equal(
      (await s.api(`/api/groups/${g.id}${p}`, { method: 'POST', body: {} })).status,
      401,
      `POST ${p}`,
    )
  assert.equal((await s.api(`/api/groups/${g.id}/events/${ev}`, { method: 'DELETE' })).status, 401)
  assert.equal((await s.api('/api/oauth/consent', { method: 'POST', body: {} })).status, 401)
  assert.equal((await s.api('/api/jobs/run', { method: 'POST' })).status, 404)
  assert.equal(
    (await s.api('/api/jobs/run', { method: 'POST', headers: { 'x-cron-secret': 'x' } })).status,
    404,
  )
})

test('/api/health es pública, no se cachea y comprueba la base de datos', async () => {
  const r = await s.api('/api/health')
  assert.equal(r.status, 200)
  assert.deepEqual(r.json, { status: 'ok' })
  assert.match(r.headers.get('cache-control') ?? '', /no-store/)
})

test('aislamiento entre grupos (multi-tenant)', async () => {
  const a = await s.user('Aaa'),
    b = await s.user('Bbb')
  const ga = await s.group(a, 'Banda A'),
    gb = await s.group(b, 'Banda B')
  const evA = (
    await s.api(`/api/groups/${ga.id}/events`, {
      method: 'POST',
      cookie: a.cookie,
      body: { type: 'practice', title: 'Privado', startsAt: '2030-01-01T20:00:00' },
    })
  ).json.data.ids[0]
  const piece = (
    await s.api(`/api/groups/${ga.id}/repertoire`, {
      method: 'POST',
      cookie: a.cookie,
      body: { title: 'Obra A' },
    })
  ).json.data.id
  const item = (
    await s.api(`/api/groups/${ga.id}/inventory`, {
      method: 'POST',
      cookie: a.cookie,
      body: { category: 'x', name: 'Tuba' },
    })
  ).json.data.id
  const pay = (
    await s.api(`/api/groups/${ga.id}/payments`, {
      method: 'POST',
      cookie: a.cookie,
      body: { type: 'income', concept: 'c', amount: 5 },
    })
  ).json.data.id

  // B no puede leer ni escribir en el grupo A
  for (const p of [
    '',
    '/events',
    `/events/${evA}`,
    '/members',
    '/repertoire',
    '/payments',
    '/inventory',
    '/communications',
    `/repertoire/${piece}/scores`,
  ])
    assert.equal((await s.api(`/api/groups/${ga.id}${p}`, { cookie: b.cookie })).status, 403, p)
  assert.equal(
    (
      await s.api(`/api/groups/${ga.id}/events`, {
        method: 'POST',
        cookie: b.cookie,
        body: { type: 'practice', title: 'x', startsAt: '2030-01-01T20:00:00' },
      })
    ).status,
    403,
  )
  assert.equal(
    (await s.api(`/api/groups/${ga.id}/events/${evA}`, { method: 'DELETE', cookie: b.cookie }))
      .status,
    403,
  )

  // Usar un id del grupo A bajo la ruta del grupo B no debe filtrar ni modificar nada
  assert.equal(
    (await s.api(`/api/groups/${gb.id}/events/${evA}`, { cookie: b.cookie })).status,
    404,
  )
  assert.equal(
    (await s.api(`/api/groups/${gb.id}/events/${evA}`, { method: 'DELETE', cookie: b.cookie }))
      .status,
    404,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${gb.id}/events/${evA}/rsvp`, {
        method: 'PUT',
        cookie: b.cookie,
        body: { forecast: 'confirmed' },
      })
    ).status < 500,
    true,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${gb.id}/payments/${pay}`, {
        method: 'PATCH',
        cookie: b.cookie,
        body: { status: 'paid' },
      })
    ).status,
    404,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${gb.id}/inventory/${item}/assign`, {
        method: 'PUT',
        cookie: b.cookie,
        body: { membershipId: null },
      })
    ).status,
    404,
  )
  assert.equal(
    (await s.api(`/api/groups/${gb.id}/repertoire/${piece}/scores`, { cookie: b.cookie })).status,
    404,
  )
  assert.equal(
    (await s.api(`/api/groups/${ga.id}/events/${evA}`, { cookie: a.cookie })).json.data.cancelledAt,
    null,
  )
  assert.equal(
    (await s.api(`/api/groups/${ga.id}/payments`, { cookie: a.cookie })).json.data[0].status,
    'pending',
  )

  // Un id de otro grupo en memberIds se ignora
  const aMember = (await s.api(`/api/groups/${ga.id}/members`, { cookie: a.cookie })).json.data[0]
    .id
  const ev2 = (
    await s.api(`/api/groups/${gb.id}/events`, {
      method: 'POST',
      cookie: b.cookie,
      body: { type: 'practice', title: 'B', startsAt: '2030-01-01T20:00:00', memberIds: [aMember] },
    })
  ).json.data.ids[0]
  assert.equal(
    (await s.api(`/api/groups/${gb.id}/events/${ev2}`, { cookie: b.cookie })).json.data.players
      .length,
    0,
  )

  // Las API keys tampoco cruzan grupos
  const key = (
    await s.api('/api/account/api-keys', {
      method: 'POST',
      cookie: b.cookie,
      body: { name: 'k', scope: 'write' },
    })
  ).json.data.key
  const v1 = (p, opts = {}) => s.api('/api/v1' + p, { ...opts, headers: { 'x-api-key': key } })
  assert.equal((await v1(`/groups/${ga.id}/events`)).status, 403)
  assert.equal(
    (
      await v1(`/groups/${ga.id}/events`, {
        method: 'POST',
        body: { type: 'practice', title: 'x', startsAt: '2030-01-01T20:00:00' },
      })
    ).status,
    403,
  )
  assert.equal((await v1(`/groups/${ga.id}/attendance`)).status, 403)
  assert.equal((await v1(`/groups/${ga.id}/inventory`)).status, 403)
  assert.equal((await v1('/me/groups')).json.data.length, 1)
})

test('matriz de permisos: un músico raso no puede administrar', async () => {
  const admin = await s.user('Adm'),
    mus = await s.user('Mus')
  const g = await s.group(admin)
  const me = await g.join(mus)
  const ev = (
    await s.api(`/api/groups/${g.id}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'practice', title: 'E', startsAt: '2030-01-01T20:00:00' },
    })
  ).json.data.ids[0]
  const piece = (
    await s.api(`/api/groups/${g.id}/repertoire`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { title: 'O' },
    })
  ).json.data.id
  const p = `/api/groups/${g.id}`
  const forbidden = [
    ['POST', '/events', { type: 'practice', title: 'x', startsAt: '2030-01-01T20:00:00' }],
    ['DELETE', `/events/${ev}`],
    ['POST', '/payments', { type: 'income', concept: 'c', amount: 1 }],
    ['POST', '/inventory', { category: 'c', name: 'n' }],
    ['POST', '/communications', { format: 'post', title: 't' }],
    ['POST', '/repertoire', { title: 't' }],
    ['POST', '/templates', { name: 'n', memberIds: [me.id] }],
    ['POST', '/layouts', { name: 'n', kind: 'parade', positions: [] }],
    ['POST', '/offers', { title: 't' }],
    ['POST', '/members', { displayName: 'x' }],
    ['PATCH', `/members/${me.id}`, { role: 'admin' }],
    ['POST', `/repertoire/${piece}/scores`, undefined],
    ['GET', '/payments/summary'],
    ['GET', `/events/${ev}/qr`],
    ['GET', '/offers'],
  ]
  for (const [method, path, body] of forbidden)
    assert.equal(
      (await s.api(p + path, { method, cookie: mus.cookie, body })).status,
      403,
      `${method} ${path}`,
    )
  // el código de invitación solo lo ve un admin
  assert.equal((await s.api(p, { cookie: mus.cookie })).json.data.inviteCode, undefined)
  assert.ok((await s.api(p, { cookie: admin.cookie })).json.data.inviteCode)
})

test('admin parcial: solo lo que su permiso permite; solo el propietario gestiona permisos', async () => {
  const owner = await s.user('Own'),
    part = await s.user('Part'),
    mus = await s.user('Mu')
  const g = await s.group(owner)
  const pm = await g.join(part),
    mm = await g.join(mus)
  const patch = (id, body, cookie = owner.cookie) =>
    s.api(`/api/groups/${g.id}/members/${id}`, { method: 'PATCH', cookie, body })

  assert.equal(
    (await patch(pm.id, { role: 'admin', permissions: ['Events'] })).json.data.permissions[0],
    'Events',
  )
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/events`, {
        method: 'POST',
        cookie: part.cookie,
        body: { type: 'practice', title: 'x', startsAt: '2030-01-01T20:00:00' },
      })
    ).status,
    201,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/payments`, {
        method: 'POST',
        cookie: part.cookie,
        body: { type: 'income', concept: 'c', amount: 1 },
      })
    ).status,
    403,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/inventory`, {
        method: 'POST',
        cookie: part.cookie,
        body: { category: 'c', name: 'n' },
      })
    ).status,
    403,
  )
  assert.equal(
    (await patch(mm.id, { role: 'admin', permissions: ['Owner'] }, part.cookie)).status,
    403,
  ) // no puede escalar
  assert.equal(
    (await s.api(`/api/groups/${g.id}/members/${mm.id}`, { method: 'DELETE', cookie: part.cookie }))
      .status,
    403,
  ) // sin permiso Members

  await patch(pm.id, { permissions: ['Events', 'Members'] })
  assert.equal(
    (await s.api(`/api/groups/${g.id}/members/${mm.id}`, { method: 'DELETE', cookie: part.cookie }))
      .status,
    200,
  )
  assert.equal(
    (await s.api(`/api/groups/${g.id}/members`, { cookie: owner.cookie })).json.data.some(
      (m) => m.id === mm.id,
    ),
    false,
  )

  // permisos inválidos o roles desconocidos
  assert.equal((await patch(pm.id, { permissions: ['Root'] })).status, 400)
  assert.equal((await patch(pm.id, { role: 'god' })).status, 400)
  assert.equal((await patch('no-existe', { role: 'member' })).status, 404)
  // un placeholder sin cuenta no puede ser admin
  const ph = (
    await s.api(`/api/groups/${g.id}/members`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { displayName: 'Sin cuenta' },
    })
  ).json.data
  const phId =
    ph.id ??
    (await s.api(`/api/groups/${g.id}/members`, { cookie: owner.cookie })).json.data.find(
      (m) => m.displayName === 'Sin cuenta',
    ).id
  assert.equal((await patch(phId, { role: 'admin' })).status, 400)
})

test('el grupo conserva siempre un propietario y reingresar no devuelve privilegios', async () => {
  const owner = await s.user('Uno'),
    second = await s.user('Dos')
  const g = await s.group(owner)
  const sm = await g.join(second)
  const ownerMember = (
    await s.api(`/api/groups/${g.id}/members`, { cookie: owner.cookie })
  ).json.data.find((m) => m.displayName === 'Uno')

  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/members/${ownerMember.id}`, {
        method: 'DELETE',
        cookie: owner.cookie,
      })
    ).status,
    409,
  )
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/members/${ownerMember.id}`, {
        method: 'PATCH',
        cookie: owner.cookie,
        body: { role: 'member' },
      })
    ).status,
    409,
  )
  assert.equal(
    (await s.api(`/api/groups/${g.id}/members`, { cookie: owner.cookie })).json.data.find(
      (m) => m.id === ownerMember.id,
    ).role,
    'admin',
  )

  await s.api(`/api/groups/${g.id}/members/${sm.id}`, {
    method: 'PATCH',
    cookie: owner.cookie,
    body: { role: 'admin', permissions: ['Owner'] },
  })
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/members/${ownerMember.id}`, {
        method: 'DELETE',
        cookie: owner.cookie,
      })
    ).status,
    200,
  ) // ya hay otro propietario
  assert.equal((await s.api(`/api/groups/${g.id}`, { cookie: owner.cookie })).status, 403)

  // el segundo propietario sale y vuelve a entrar: solo recupera el rol de músico
  assert.equal(
    (
      await s.api(`/api/groups/${g.id}/members/${sm.id}`, {
        method: 'DELETE',
        cookie: second.cookie,
      })
    ).status,
    409,
  ) // ahora es el último
  await s.api('/api/groups/join', { method: 'POST', cookie: owner.cookie, body: { code: g.code } })
  const back = (await s.api(`/api/groups/${g.id}`, { cookie: owner.cookie })).json.data.membership
  assert.equal(back.role, 'member')
  assert.deepEqual(back.permissions, [])
  assert.equal(
    (await s.api(`/api/groups/${g.id}/payments/summary`, { cookie: owner.cookie })).status,
    403,
  )
})

test('sesiones: cookie segura, logout, límite de intentos y contraseñas', async () => {
  const r = await fetch(s.base + '/api/auth/register', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({
      name: 'Sess',
      email: 'sess@t.es',
      password: 'password1',
      acceptTerms: true,
    }),
  })
  const cookieHeader = r.headers.get('set-cookie')
  assert.match(cookieHeader, /HttpOnly/i)
  assert.match(cookieHeader, /SameSite=Lax/i)
  assert.match(cookieHeader, /Secure/i)
  const cookie = cookieHeader.split(';')[0]
  assert.equal((await s.api('/api/auth/me', { cookie })).status, 200)
  await s.api('/api/auth/logout', { method: 'POST', cookie })
  assert.equal((await s.api('/api/groups', { cookie })).status, 401) // la sesión se invalida en servidor
  assert.equal((await s.api('/api/groups', { cookie: 'legato_session=inventada' })).status, 401)

  assert.equal(
    (
      await s.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'Dup', email: 'SESS@t.es', password: 'password1', acceptTerms: true },
      })
    ).status,
    409,
  )
  assert.equal(
    (
      await s.api('/api/auth/register', {
        method: 'POST',
        body: { name: 'X', email: 'x@t.es', password: '1234567', acceptTerms: true },
      })
    ).status,
    400,
  )

  const bad = () =>
    s.api('/api/auth/login', {
      method: 'POST',
      body: { email: 'sess@t.es', password: 'mala-contraseña' },
    })
  for (let i = 0; i < 4; i++) assert.equal((await bad()).status, 401)
  const blocked = await bad()
  assert.equal(blocked.status, 429)
  assert.ok(blocked.headers.get('retry-after'))
  // incluso con la contraseña correcta mientras dura el bloqueo
  assert.equal(
    (
      await s.api('/api/auth/login', {
        method: 'POST',
        body: { email: 'sess@t.es', password: 'password1' },
      })
    ).status,
    429,
  )
  // otro email no se ve afectado
  assert.equal(
    (
      await s.api('/api/auth/login', {
        method: 'POST',
        body: { email: 'otro@t.es', password: 'x' },
      })
    ).status,
    401,
  )
})

test('API keys y OAuth: alcance, revocación y separación de superficies', async () => {
  const u = await s.user('Key')
  const g = await s.group(u)
  const read = (
    await s.api('/api/account/api-keys', {
      method: 'POST',
      cookie: u.cookie,
      body: { name: 'r', scope: 'read' },
    })
  ).json.data
  assert.equal(
    (
      await s.api('/api/account/api-keys', {
        method: 'POST',
        cookie: u.cookie,
        body: { name: 'r', scope: 'root' },
      })
    ).status,
    400,
  )
  const h = (key) => ({ 'x-api-key': key })
  // una clave no sirve en la API interna ni para gestionar claves
  assert.equal((await s.api('/api/groups', { headers: h(read.key) })).status, 401)
  assert.equal((await s.api('/api/account/api-keys', { headers: h(read.key) })).status, 401)
  assert.equal(
    (
      await s.api('/api/account/api-keys', {
        method: 'POST',
        headers: h(read.key),
        body: { name: 'x', scope: 'write' },
      })
    ).status,
    401,
  )
  // y la sesión sola no sirve en v1
  assert.equal((await s.api('/api/v1/me/groups', { cookie: u.cookie })).status, 401)
  assert.equal(
    (await s.api('/api/v1/me/groups', { headers: h('lg_' + '0'.repeat(48)) })).status,
    401,
  )
  assert.equal(
    (await s.api('/api/v1/me/groups', { headers: h('lgo_' + '0'.repeat(64)) })).status,
    401,
  )
  // la clave guardada es un hash: se puede listar sin ver el secreto
  const listed = (await s.api('/api/account/api-keys', { cookie: u.cookie })).json.data
  assert.ok(!JSON.stringify(listed).includes(read.key))
  // otro usuario no puede revocar mi clave
  const other = await s.user('Otro')
  assert.equal(
    (await s.api(`/api/account/api-keys/${read.id}`, { method: 'DELETE', cookie: other.cookie }))
      .status,
    404,
  )
  assert.equal((await s.api('/api/v1/me/groups', { headers: h(read.key) })).status, 200)
  // las escrituras con clave de lectura devuelven 403 también en MCP
  const mcp = await fetch(s.base + '/mcp', {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${read.key}` },
    body: JSON.stringify({
      jsonrpc: '2.0',
      id: 1,
      method: 'tools/call',
      params: {
        name: 'create_group_event',
        arguments: { groupId: g.id, type: 'practice', title: 'x', startsAt: '2030-01-01T20:00:00' },
      },
    }),
  }).then((r) => r.json())
  assert.ok(mcp.error)
})

test('robustez: entradas malformadas dan 4xx, nunca 500', async () => {
  const u = await s.user('Rob')
  const g = await s.group(u)
  const cases = [
    ['/api/auth/login', 'POST', '{no json'],
    ['/api/auth/register', 'POST', 'null'],
    [`/api/groups/${g.id}/events`, 'POST', '[]'],
    [
      `/api/groups/${g.id}/events`,
      'POST',
      JSON.stringify({ type: 'practice', title: 'x'.repeat(500), startsAt: '2030-01-01T20:00:00' }),
    ],
    [
      `/api/groups/${g.id}/payments`,
      'POST',
      JSON.stringify({ type: 'income', concept: 'c', amount: 'mucho' }),
    ],
    [
      `/api/groups/${g.id}/communications`,
      'POST',
      JSON.stringify({ format: 'survey', title: 't', options: Array(50).fill('x') }),
    ],
    ['/api/groups/join', 'POST', JSON.stringify({ code: 12345 })],
    ['/api/oauth/consent', 'POST', '{}'],
  ]
  for (const [path, method, body] of cases) {
    const res = await s.api(path, { method, cookie: u.cookie, body })
    assert.ok(res.status >= 400 && res.status < 500, `${method} ${path} -> ${res.status}`)
  }
  // filtros con caracteres de inyección SQL se tratan como datos
  const q = encodeURIComponent("' OR 1=1 --")
  assert.equal(
    (await s.api(`/api/groups/${g.id}/events?type=${q}&from=${q}`, { cookie: u.cookie })).status,
    200,
  )
  assert.equal(
    (await s.api(`/api/groups/${g.id}/attendance?type=${q}&memberId=${q}`, { cookie: u.cookie }))
      .status,
    200,
  )
  assert.equal((await s.api(`/api/offers?instrumentId=${q}`, { cookie: u.cookie })).status, 200)
  const weird = await s.api('/api/groups', {
    method: 'POST',
    cookie: u.cookie,
    body: { displayName: `Robert'); DROP TABLE users;-- <script>` },
  })
  assert.ok([200, 201].includes(weird.status), String(weird.status))
  assert.equal((await s.api('/api/auth/me', { cookie: u.cookie })).status, 200)
  assert.equal((await s.api('/api/groups/no-existe', { cookie: u.cookie })).status, 403)
})

test('cabeceras de seguridad y no-cache en la API', async () => {
  const api = await fetch(s.base + '/api/instruments')
  assert.equal(api.headers.get('x-content-type-options'), 'nosniff')
  assert.equal(api.headers.get('x-frame-options'), 'DENY')
  assert.ok(api.headers.get('referrer-policy'))
  assert.equal(api.headers.get('cache-control'), 'no-store')
  const page = await fetch(s.base + '/login')
  assert.equal(page.status, 200)
  assert.equal(page.headers.get('x-frame-options'), 'DENY')
})

test('OAuth: validaciones de seguridad del flujo', async () => {
  const u = await s.user('Oa')
  const post = (path, body, json = true) =>
    fetch(s.base + path, {
      method: 'POST',
      headers: { 'content-type': json ? 'application/json' : 'application/x-www-form-urlencoded' },
      body: json ? JSON.stringify(body) : new URLSearchParams(body),
    })
  const redirect = 'https://app.example.com/cb'
  assert.equal((await post('/oauth/register', { redirect_uris: [] })).status, 400)
  assert.equal(
    (await post('/oauth/register', { redirect_uris: ['https://ok.com/cb', 'http://evil.com/x'] }))
      .status,
    400,
  )
  const reg = await (
    await post('/oauth/register', { client_name: 'C', redirect_uris: [redirect] })
  ).json()
  const challenge = 'A'.repeat(43)
  const consent = (body) =>
    s.api('/api/oauth/consent', {
      method: 'POST',
      cookie: u.cookie,
      body: {
        client_id: reg.client_id,
        redirect_uri: redirect,
        code_challenge: challenge,
        approve: true,
        ...body,
      },
    })
  assert.equal((await consent({ redirect_uri: 'https://evil.com/cb' })).status, 400) // redirect no registrado
  assert.equal((await consent({ client_id: 'lgc_falso' })).status, 400)
  assert.equal((await consent({ scope: 'admin' })).status, 400)
  assert.equal((await consent({ code_challenge: 'corto' })).status, 400)
  assert.equal(
    (
      await s.api(
        `/api/oauth/client?client_id=${reg.client_id}&redirect_uri=${encodeURIComponent('https://evil.com/cb')}`,
        { cookie: u.cookie },
      )
    ).status,
    400,
  )

  const code = new URL((await consent({})).json.redirect).searchParams.get('code')
  const t = (body) =>
    post('/oauth/token', { client_id: reg.client_id, ...body }, false).then(async (r) => ({
      status: r.status,
      json: await r.json(),
    }))
  assert.equal(
    (
      await t({
        grant_type: 'authorization_code',
        code,
        redirect_uri: 'https://evil.com/cb',
        code_verifier: 'a'.repeat(50),
      })
    ).status,
    400,
  ) // el código se quema al fallar
  assert.equal(
    (
      await t({
        grant_type: 'authorization_code',
        code,
        redirect_uri: redirect,
        code_verifier: 'a'.repeat(50),
      })
    ).status,
    400,
  )
  assert.equal(
    (await t({ grant_type: 'password', username: 'x' })).json.error,
    'unsupported_grant_type',
  )
  assert.equal(
    (
      await post(
        '/oauth/token',
        { grant_type: 'refresh_token', refresh_token: 'x', client_id: 'lgc_falso' },
        false,
      )
    ).status,
    401,
  )
  // un código de otro cliente no sirve
  const reg2 = await (
    await post('/oauth/register', { client_name: 'C2', redirect_uris: [redirect] })
  ).json()
  const code2 = new URL((await consent({})).json.redirect).searchParams.get('code')
  const stolen = await post(
    '/oauth/token',
    {
      grant_type: 'authorization_code',
      code: code2,
      redirect_uri: redirect,
      code_verifier: 'a'.repeat(50),
      client_id: reg2.client_id,
    },
    false,
  )
  assert.equal(stolen.status, 400)
})
