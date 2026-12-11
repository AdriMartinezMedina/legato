import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  expandRecurrence,
  distanceMeters,
  registerSchema,
  loginSchema,
  eventSchema,
  communicationSchema,
  paymentSchema,
  checkinSchema,
  layoutSchema,
  voteSchema,
  rsvpSchema,
} from '../server/utils/schemas.ts'
import { s256, validRedirectUri, normalizeScope, scopeToLevel } from '../server/utils/oauth.ts'
import {
  encodeCursor,
  decodeCursor,
  pageLimit,
  hashKey,
  newApiKey,
} from '../server/utils/apiauth.ts'
import { zonedToEpoch } from '../server/utils/notify.ts'
import { hitInMemory } from '../server/utils/throttle.ts'
import { databaseProvider, storageLocation } from '../server/utils/legal.ts'
import { secretMatches } from '../server/utils/cron.ts'
import { reconnecting, addColumn } from '../server/utils/db.ts'
import { resendKey } from '../server/utils/mail.ts'
import { DatabaseSync } from 'node:sqlite'

test('expandRecurrence: semanal, quincenal, mensual y límites', () => {
  assert.equal(expandRecurrence('2026-09-01T20:00:00', 'weekly', '2026-11-17T23:00:00').length, 12)
  assert.deepEqual(expandRecurrence('2026-09-01T20:00:00', 'biweekly', '2026-09-30T00:00:00'), [
    '2026-09-01T20:00:00',
    '2026-09-15T20:00:00',
    '2026-09-29T20:00:00',
  ])
  assert.deepEqual(expandRecurrence('2026-01-31T10:00:00', 'monthly', '2026-04-30T00:00:00'), [
    '2026-01-31T10:00:00',
    '2026-02-28T10:00:00',
    '2026-03-31T10:00:00',
  ])
  assert.equal(expandRecurrence('2026-01-01T10:00:00', 'weekly', '2040-01-01T00:00:00').length, 50)
  assert.deepEqual(expandRecurrence('2026-09-01T20:00:00', 'weekly', '2026-08-01T00:00:00'), [])
  assert.deepEqual(expandRecurrence('2026-09-01T20:00:00', 'weekly', '2026-09-01T20:00:00'), [
    '2026-09-01T20:00:00',
  ])
})

test('expandRecurrence: la hora local no cambia al cruzar el cambio de hora', () => {
  const dates = expandRecurrence('2026-10-20T20:00:00', 'weekly', '2026-11-10T23:00:00')
  assert.ok(dates.every((d) => d.endsWith('T20:00:00')))
})

test('distanceMeters', () => {
  assert.equal(distanceMeters(39.47, -0.376, 39.47, -0.376), 0)
  assert.ok(Math.abs(distanceMeters(0, 0, 1, 0) - 111195) < 200)
  assert.equal(
    Math.round(distanceMeters(10, 10, 11, 12)),
    Math.round(distanceMeters(11, 12, 10, 10)),
  )
  assert.ok(distanceMeters(39.4701, -0.3761, 39.47, -0.376) < 150)
})

test('schemas de entrada', () => {
  assert.equal(
    registerSchema.parse({
      name: ' Ana ',
      email: ' ANA@X.ES ',
      password: 'password1',
      acceptTerms: true,
    }).email,
    'ana@x.es',
  )
  assert.equal(
    registerSchema.safeParse({ name: 'a', email: 'a@x.es', password: 'short' }).success,
    false,
  )
  // sin aceptar los términos, o menor sin datos del tutor
  assert.equal(
    registerSchema.safeParse({ name: 'a', email: 'a@x.es', password: 'password1' }).success,
    false,
  )
  assert.equal(
    registerSchema.safeParse({
      name: 'a',
      email: 'a@x.es',
      password: 'password1',
      acceptTerms: true,
      minor: true,
    }).success,
    false,
  )
  assert.equal(
    registerSchema.safeParse({ name: '', email: 'a@x.es', password: 'password1' }).success,
    false,
  )
  assert.equal(loginSchema.safeParse({ email: "x' OR '1'='1", password: 'x' }).success, false)

  const ev = { type: 'practice', title: 'E', startsAt: '2026-09-01T20:00:00' }
  assert.equal(eventSchema.safeParse(ev).success, true)
  assert.equal(eventSchema.parse(ev).timezone, 'Europe/Madrid')
  for (const bad of [
    { type: 'party' },
    { title: '' },
    { startsAt: 'mañana' },
    { videoURL: 'no-url' },
    { maxAttendance: 0 },
    { location: { lat: 91, lng: 0 } },
    { repeat: { frequency: 'daily', until: '2026-10-01T00:00:00' } },
  ]) {
    assert.equal(eventSchema.safeParse({ ...ev, ...bad }).success, false, JSON.stringify(bad))
  }

  assert.equal(
    communicationSchema.safeParse({ format: 'survey', title: 't', options: ['a'] }).success,
    false,
  )
  assert.equal(
    communicationSchema.safeParse({ format: 'survey', title: 't', options: ['a', 'b'] }).success,
    true,
  )
  assert.equal(communicationSchema.safeParse({ format: 'post', title: 't' }).success, true)

  assert.equal(
    paymentSchema.parse({ type: 'income', concept: 'c', amount: 5, currency: 'usd' }).currency,
    'USD',
  )
  for (const amount of [0, -1, 1e8])
    assert.equal(paymentSchema.safeParse({ type: 'income', concept: 'c', amount }).success, false)

  assert.equal(checkinSchema.safeParse({ via: 'QR', token: 'short' }).success, false)
  assert.equal(checkinSchema.safeParse({ via: 'GeoLoc', lat: 1, lng: 2 }).success, true)
  assert.equal(checkinSchema.safeParse({ via: 'NFC' }).success, false)
  assert.equal(
    layoutSchema.safeParse({
      name: 'n',
      kind: 'parade',
      positions: [{ membershipId: 'a', x: 101, y: 0 }],
    }).success,
    false,
  )
  assert.equal(voteSchema.safeParse({ optionIdx: -1 }).success, false)
  assert.equal(rsvpSchema.safeParse({ forecast: 'maybe' }).success, false)
})

test('PKCE S256 (vector RFC 7636) y redirect URIs', () => {
  assert.equal(
    s256('dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk'),
    'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM',
  )
  for (const ok of [
    'https://claude.ai/api/mcp/auth_callback',
    'http://localhost:8080/cb',
    'http://127.0.0.1/cb',
    'cursor://anysphere.cursor-retrieval/oauth/callback',
  ])
    assert.equal(validRedirectUri(ok), true, ok)
  for (const bad of [
    'http://evil.com/cb',
    'javascript:alert(1)',
    'data:text/html,x',
    'https://a.com/cb#frag',
    'no es url',
    '',
  ])
    assert.equal(validRedirectUri(bad), false, bad)
})

test('scopes OAuth', () => {
  assert.deepEqual(normalizeScope(undefined), ['public-api:read'])
  assert.deepEqual(normalizeScope('public-api:read public-api:write'), [
    'public-api:read',
    'public-api:write',
  ])
  assert.equal(normalizeScope('admin'), null)
  assert.equal(normalizeScope('public-api:read admin'), null)
  assert.equal(scopeToLevel('public-api:read'), 'read')
  assert.equal(scopeToLevel('public-api:read public-api:write'), 'write')
})

test('cursores, límites de página y claves', () => {
  assert.deepEqual(decodeCursor(encodeCursor('2026-01-01T10:00:00', 'abc')), [
    '2026-01-01T10:00:00',
    'abc',
  ])
  assert.equal(decodeCursor('###'), null)
  assert.equal(decodeCursor(Buffer.from('{"a":1}').toString('base64url')), null)
  assert.equal(decodeCursor(undefined), null)
  assert.equal(pageLimit({}), 20)
  assert.equal(pageLimit({ limit: '0' }), 20)
  assert.equal(pageLimit({ limit: '1000' }), 100)
  assert.equal(pageLimit({ limit: '-5' }), 1)
  assert.equal(pageLimit({ limit: 'abc' }), 20)
  const k = newApiKey()
  assert.match(k, /^lg_[0-9a-f]{48}$/)
  assert.notEqual(newApiKey(), k)
  assert.equal(hashKey(k).length, 64)
  assert.notEqual(hashKey(k), k)
})

test('zonedToEpoch respeta horario de verano e invierno', () => {
  assert.equal(
    new Date(zonedToEpoch('2026-07-01T20:00:00', 'Europe/Madrid')).toISOString(),
    '2026-07-01T18:00:00.000Z',
  )
  assert.equal(
    new Date(zonedToEpoch('2026-12-01T20:00:00', 'Europe/Madrid')).toISOString(),
    '2026-12-01T19:00:00.000Z',
  )
  assert.equal(
    new Date(zonedToEpoch('2026-07-01T20:00:00', 'America/New_York')).toISOString(),
    '2026-07-02T00:00:00.000Z',
  )
  assert.equal(
    new Date(zonedToEpoch('2026-07-01T20:00:00', 'UTC')).toISOString(),
    '2026-07-01T20:00:00.000Z',
  )
})

test('límite de peticiones por ventana (contador en memoria)', () => {
  const t = 1_000_000
  const ok = (k, now) => hitInMemory(k, 2, 1000, now).ok
  assert.equal(ok('k1', t), true)
  assert.equal(ok('k1', t + 1), true)
  assert.equal(ok('k1', t + 2), false)
  assert.equal(hitInMemory('k1', 2, 1000, t + 2).retryAfterMs, 998)
  assert.equal(ok('k2', t + 2), true)
  assert.equal(ok('k1', t + 1001), true)
})

test('scrub: quita emails, IBAN, tokens y secretos antes de enviar errores fuera', async () => {
  const { scrubText, scrubEvent } = await import('../shared/utils/scrub.ts')
  assert.equal(
    scrubText('Fallo al avisar a ana.lopez+banda@correo.es (IBAN ES91 2100 0418 4502 0005 1332)'),
    'Fallo al avisar a [email] (IBAN [iban])',
  )
  assert.equal(scrubText('Authorization: Bearer abc.def-123'), 'Authorization: Bearer [token]')
  assert.equal(scrubText(`clave lg_${'a1'.repeat(24)} usada`), 'clave [api-key] usada')
  assert.equal(
    scrubText('/api/reset?token=XYZ123&x=1 y code=abc'),
    '/api/reset?token=[filtrado]&x=1 y code=[filtrado]',
  )
  const ev = scrubEvent({
    message: 'sin datos de pepe@t.es',
    user: { id: 'u1', email: 'pepe@t.es', ip_address: '1.2.3.4' },
    request: {
      url: 'https://legato.test/s?token=secreto',
      query_string: 'token=secreto',
      cookies: { legato_session: 'abc' },
      data: { password: 'x' },
      headers: { cookie: 'legato_session=abc', 'user-agent': 'Firefox', authorization: 'Bearer z' },
    },
    exception: { values: [{ value: 'No existe pepe@t.es' }] },
    breadcrumbs: [{ message: 'GET /x', data: { url: '/x?code=1', iban: 'ES00' } }],
    extra: { email: 'pepe@t.es', nested: { secretKey: 'k' } },
  })
  assert.deepEqual(ev.user, { id: 'u1' })
  assert.equal(ev.message, 'sin datos de [email]')
  assert.equal(ev.request.cookies, undefined)
  assert.equal(ev.request.data, undefined)
  assert.equal(ev.request.url, 'https://legato.test/s?token=[filtrado]')
  assert.equal(ev.request.query_string, '[filtrado]')
  assert.deepEqual(ev.request.headers, {
    cookie: '[filtrado]',
    'user-agent': 'Firefox',
    authorization: '[filtrado]',
  })
  assert.equal(ev.exception.values[0].value, 'No existe [email]')
  assert.deepEqual(ev.breadcrumbs[0].data, { url: '/x?code=[filtrado]', iban: '[filtrado]' })
  assert.deepEqual(ev.extra, { email: '[email]', nested: { secretKey: '[filtrado]' } })
})

test('databaseProvider reconoce Turso y su región', () => {
  assert.deepEqual(databaseProvider('libsql://legato-prod-x.aws-eu-west-1.turso.io'), {
    name: 'Turso (ChiselStrike, Inc.)',
    location: 'UE (AWS eu-west-1)',
  })
  assert.equal(
    databaseProvider('libsql://db-x.aws-us-east-1.turso.io').location,
    'AWS us-east-1 (cláusulas contractuales tipo)',
  )
  assert.equal(databaseProvider('libsql://db-x.turso.io').location, '—')
  assert.equal(databaseProvider('./data/legato.db'), null)
  assert.equal(databaseProvider('http://127.0.0.1:8080'), null)
})

test('secretMatches exige secreto configurado e igual', () => {
  assert.equal(secretMatches(undefined, ''), false)
  assert.equal(secretMatches('', ''), false)
  assert.equal(secretMatches('abc', 'abd'), false)
  assert.equal(secretMatches('abc', undefined), false)
  assert.equal(secretMatches('abc', 'abc'), true)
})

test('reconnecting reabre la conexión una vez si Turso perdió la sesión', () => {
  let opened = 0
  let failNext = 0
  const connect = () => {
    const id = ++opened
    return {
      exec: () => id,
      prepare: () => {
        if (failNext > 0 && id === 1) {
          failNext--
          throw new Error(
            'Hrana(Api("status=404 Not Found, body={\\"error\\":\\"stream not found: a:b\\"}"))',
          )
        }
        return { get: () => id }
      },
      close: () => {},
    }
  }
  const db = reconnecting(connect)
  assert.equal(db.prepare('SELECT 1').get(), 1)
  failNext = 1
  assert.equal(db.prepare('SELECT 1').get(), 2)
  assert.equal(opened, 2)
  // Otros errores no reconectan
  const broken = reconnecting(() => ({
    exec: () => {
      throw new Error('SQLite error: no such table: x')
    },
    prepare: () => ({}),
  }))
  assert.throws(() => broken.exec('SELECT * FROM x'), /no such table/)
})

test('addColumn tolera que otra instancia añada la columna a la vez', () => {
  const d = new DatabaseSync(':memory:')
  d.exec('CREATE TABLE t (id TEXT)')
  assert.equal(addColumn(d, 't', 'a', 'TEXT'), true)
  assert.equal(addColumn(d, 't', 'a', 'TEXT'), false)
  // Carrera: la comprobación no ve la columna, pero el ALTER llega tarde
  const racing = {
    prepare: (sql) => (sql.startsWith('PRAGMA') ? { all: () => [{ name: 'id' }] } : d.prepare(sql)),
    exec: (sql) => d.exec(sql),
  }
  assert.equal(addColumn(racing, 't', 'a', 'TEXT'), false)
  assert.throws(() => addColumn(racing, 'no_existe', 'a', 'TEXT'), /no such table/)
  d.close()
})

test('la clave de Resend sale de LEGATO_RESEND_KEY o, si falta, de RESEND_API_KEY (integración de Vercel)', () => {
  const saved = { a: process.env.LEGATO_RESEND_KEY, b: process.env.RESEND_API_KEY }
  try {
    delete process.env.LEGATO_RESEND_KEY
    process.env.RESEND_API_KEY = 're_vercel'
    assert.equal(resendKey(), 're_vercel')
    process.env.LEGATO_RESEND_KEY = 're_propia'
    assert.equal(resendKey(), 're_propia')
  } finally {
    for (const [k, v] of [
      ['LEGATO_RESEND_KEY', saved.a],
      ['RESEND_API_KEY', saved.b],
    ])
      if (v === undefined) delete process.env[k]
      else process.env[k] = v
  }
})

test('la ubicación de los archivos solo se afirma con la jurisdicción UE de R2', () => {
  assert.equal(
    storageLocation('https://abc.eu.r2.cloudflarestorage.com'),
    'UE (jurisdicción UE de R2)',
  )
  assert.equal(storageLocation('https://abc.r2.cloudflarestorage.com'), '—')
  assert.equal(storageLocation('https://s3.eu-west-1.amazonaws.com'), '—')
  assert.equal(storageLocation(''), '—')
})
