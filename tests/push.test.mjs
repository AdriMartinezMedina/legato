import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import {
  createDecipheriv,
  createECDH,
  createPublicKey,
  generateKeyPairSync,
  hkdfSync,
  randomBytes,
  verify,
} from 'node:crypto'
import { startServer } from './helpers.mjs'

const PUSH_PORT = 3961,
  FCM_PORT = 3962
let s, push, fcm
const received = [],
  fcmReceived = []
let pushStatus = 201

before(async () => {
  push = http
    .createServer((req, res) => {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        received.push({ url: req.url, headers: req.headers, body: Buffer.concat(chunks) })
        res.statusCode = req.url.includes('/gone') ? 410 : pushStatus
        res.end()
      })
    })
    .listen(PUSH_PORT)

  fcm = http
    .createServer((req, res) => {
      const chunks = []
      req.on('data', (c) => chunks.push(c))
      req.on('end', () => {
        const body = Buffer.concat(chunks).toString()
        if (req.url === '/token') {
          res.setHeader('content-type', 'application/json')
          return res.end(JSON.stringify({ access_token: 'tok-123', expires_in: 3600 }))
        }
        const msg = JSON.parse(body).message
        fcmReceived.push({ url: req.url, auth: req.headers.authorization, msg })
        if (msg.token.startsWith('dead')) {
          res.statusCode = 404
          return res.end(
            '{"error":{"status":"NOT_FOUND","details":[{"errorCode":"UNREGISTERED"}]}}',
          )
        }
        res.end('{"name":"ok"}')
      })
    })
    .listen(FCM_PORT)

  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
  const account = {
    project_id: 'legato-test',
    client_email: 'x@legato-test.iam.gserviceaccount.com',
    private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }),
    token_uri: `http://localhost:${FCM_PORT}/token`,
  }
  s = await startServer({
    port: 3963,
    name: 'push',
    env: {
      LEGATO_PUSH_ALLOW_HTTP: '1',
      LEGATO_FCM_SERVICE_ACCOUNT: JSON.stringify(account),
      LEGATO_FCM_BASE: `http://localhost:${FCM_PORT}`,
    },
  })
})
after(() => {
  s?.stop()
  push?.close()
  fcm?.close()
})

/** Dispositivo simulado: genera sus claves como un navegador y descifra lo que recibe. */
function device() {
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  const auth = randomBytes(16)
  return {
    keys: { p256dh: ecdh.getPublicKey().toString('base64url'), auth: auth.toString('base64url') },
    decrypt(body) {
      const salt = body.subarray(0, 16),
        idlen = body[20]
      const serverPub = body.subarray(21, 21 + idlen),
        data = body.subarray(21 + idlen)
      const prk = Buffer.from(
        hkdfSync(
          'sha256',
          ecdh.computeSecret(serverPub),
          auth,
          Buffer.concat([Buffer.from('WebPush: info\0'), ecdh.getPublicKey(), serverPub]),
          32,
        ),
      )
      const cek = Buffer.from(
        hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
      )
      const nonce = Buffer.from(
        hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
      )
      const d = createDecipheriv('aes-128-gcm', cek, nonce)
      d.setAuthTag(data.subarray(data.length - 16))
      const plain = Buffer.concat([d.update(data.subarray(0, data.length - 16)), d.final()])
      assert.equal(plain[plain.length - 1], 2, 'delimitador de relleno')
      return JSON.parse(plain.subarray(0, plain.length - 1).toString())
    },
  }
}
const wait = async (cond, ms = 3000) => {
  for (let i = 0; i < ms / 50; i++) {
    if (cond()) return true
    await new Promise((r) => setTimeout(r, 50))
  }
  return false
}
const sub = (dev, path = '/ok') => ({
  kind: 'web',
  subscription: { endpoint: `http://localhost:${PUSH_PORT}${path}`, keys: dev.keys },
})

test('push web: suscripción, cifrado RFC 8291, VAPID y entrega al llegar un aviso', async () => {
  const admin = await s.user('Ana'),
    mus = await s.user('Bea')
  const g = await s.group(admin)
  await g.join(mus)

  const cfg = (await s.api('/api/push/config', { cookie: mus.cookie })).json.data
  assert.ok(cfg.vapidPublicKey && cfg.fcm)
  assert.equal((await s.api('/api/push/config')).status, 401)

  const dev = device()
  assert.equal(
    (await s.api('/api/push/subscribe', { method: 'POST', cookie: mus.cookie, body: sub(dev) }))
      .status,
    201,
  )
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: mus.cookie })).json.data.pushDevices,
    1,
  )

  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Ensayo general', body: 'Traed el uniforme' },
  })
  assert.ok(await wait(() => received.length >= 1), 'el push llegó')
  const r = received[0]
  assert.equal(r.headers['content-encoding'], 'aes128gcm')
  assert.deepEqual(dev.decrypt(r.body), {
    title: 'Ensayo general',
    body: 'Traed el uniforme',
    link: `/groups/${g.id}/communications`,
    tag: 'legato',
  })

  // VAPID: JWT ES256 firmado con la clave pública que publica el servidor
  const [, t, k] = r.headers.authorization.match(/^vapid t=(\S+), k=(\S+)$/)
  assert.equal(k, cfg.vapidPublicKey)
  const [h, c, sig] = t.split('.')
  const claims = JSON.parse(Buffer.from(c, 'base64url'))
  assert.equal(claims.aud, `http://localhost:${PUSH_PORT}`)
  assert.ok(claims.exp > Date.now() / 1000)
  const pub = Buffer.from(k, 'base64url')
  const key = createPublicKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: pub.subarray(1, 33).toString('base64url'),
      y: pub.subarray(33).toString('base64url'),
    },
    format: 'jwk',
  })
  assert.ok(
    verify(
      'sha256',
      Buffer.from(`${h}.${c}`),
      { key, dsaEncoding: 'ieee-p1363' },
      Buffer.from(sig, 'base64url'),
    ),
  )

  // el autor no recibe su propio aviso y la preferencia desactiva el envío
  const n = received.length
  await s.api('/api/account/preferences', {
    method: 'PUT',
    cookie: mus.cookie,
    body: { notifyPush: false },
  })
  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Otro' },
  })
  await new Promise((r) => setTimeout(r, 400))
  assert.equal(received.length, n)
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: mus.cookie })).json.data.notifyEmail,
    true,
    'actualizar push no toca el email',
  )
})

test('push web: envío de prueba, baja y limpieza de dispositivos caducados (410)', async () => {
  const u = await s.user('Carl')
  assert.equal((await s.api('/api/push/test', { method: 'POST', cookie: u.cookie })).status, 409)
  const dev = device()
  await s.api('/api/push/subscribe', { method: 'POST', cookie: u.cookie, body: sub(dev) })
  const t = (await s.api('/api/push/test', { method: 'POST', cookie: u.cookie })).json.data
  assert.deepEqual(t, { devices: 1, delivered: 1 })

  await s.api('/api/push/subscribe', {
    method: 'POST',
    cookie: u.cookie,
    body: sub(device(), '/gone'),
  })
  const t2 = (await s.api('/api/push/test', { method: 'POST', cookie: u.cookie })).json.data
  assert.equal(t2.devices, 2)
  assert.equal(t2.delivered, 1)
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: u.cookie })).json.data.pushDevices,
    1,
    'el 410 elimina el dispositivo',
  )

  const ep = `http://localhost:${PUSH_PORT}/ok`
  assert.equal(
    (
      await s.api('/api/push/unsubscribe', {
        method: 'POST',
        cookie: u.cookie,
        body: { endpoint: ep },
      })
    ).json.data.removed,
    1,
  )
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: u.cookie })).json.data.pushDevices,
    0,
  )
})

test('push: validación, aislamiento entre usuarios y límite de dispositivos', async () => {
  const a = await s.user('Dora'),
    b = await s.user('Eli')
  const post = (u, body) => s.api('/api/push/subscribe', { method: 'POST', cookie: u.cookie, body })
  assert.equal(
    (await post(a, { kind: 'web', subscription: { endpoint: 'nope', keys: device().keys } }))
      .status,
    400,
  )
  assert.equal(
    (
      await post(a, {
        kind: 'web',
        subscription: {
          endpoint: `http://localhost:${PUSH_PORT}/x`,
          keys: { p256dh: 'abc', auth: 'abc' },
        },
      })
    ).status,
    400,
  )
  assert.equal((await post(a, { kind: 'fcm', token: 'corto', platform: 'android' })).status, 400)
  assert.equal(
    (await s.api('/api/push/subscribe', { method: 'POST', body: sub(device()) })).status,
    401,
  )

  const dev = device(),
    shared = sub(dev, '/shared')
  await post(a, shared)
  assert.equal(
    (
      await s.api('/api/push/unsubscribe', {
        method: 'POST',
        cookie: b.cookie,
        body: { endpoint: shared.subscription.endpoint },
      })
    ).json.data.removed,
    0,
    'otro usuario no puede darlo de baja',
  )
  await post(b, shared) // el dispositivo cambia de cuenta
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: a.cookie })).json.data.pushDevices,
    0,
  )
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: b.cookie })).json.data.pushDevices,
    1,
  )

  for (let i = 0; i < 12; i++) await post(a, sub(device(), `/d${i}`))
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: a.cookie })).json.data.pushDevices,
    10,
  )
})

test('push web: sin HTTPS ni nombre público el servidor rechaza el endpoint (SSRF)', async () => {
  const strict = await startServer({ port: 3964, name: 'push-strict' })
  try {
    const u = await strict.user('Fran')
    for (const endpoint of [
      'http://push.example.com/x',
      'https://localhost/x',
      'https://127.0.0.1/x',
      'https://10.0.0.5/x',
      'https://[::1]/x',
      'https://intranet/x',
      'https://user:pw@push.example.com/x',
    ])
      assert.equal(
        (
          await strict.api('/api/push/subscribe', {
            method: 'POST',
            cookie: u.cookie,
            body: { kind: 'web', subscription: { endpoint, keys: device().keys } },
          })
        ).status,
        400,
        endpoint,
      )
    assert.equal(
      (
        await strict.api('/api/push/subscribe', {
          method: 'POST',
          cookie: u.cookie,
          body: {
            kind: 'web',
            subscription: {
              endpoint: 'https://fcm.googleapis.com/fcm/send/abc',
              keys: device().keys,
            },
          },
        })
      ).status,
      201,
    )
    assert.equal(
      (
        await strict.api('/api/push/subscribe', {
          method: 'POST',
          cookie: u.cookie,
          body: { kind: 'fcm', token: 'x'.repeat(40), platform: 'ios' },
        })
      ).status,
      501,
      'sin FCM configurado',
    )
  } finally {
    strict.stop()
  }
})

test('push nativo (FCM): token OAuth, mensaje HTTP v1 y limpieza de tokens no registrados', async () => {
  const admin = await s.user('Gus'),
    mus = await s.user('Hana')
  const g = await s.group(admin)
  await g.join(mus)
  const post = (token) =>
    s.api('/api/push/subscribe', {
      method: 'POST',
      cookie: mus.cookie,
      body: { kind: 'fcm', token, platform: 'android' },
    })
  assert.equal((await post('live-' + 'a'.repeat(40))).status, 201)
  assert.equal((await post('dead-' + 'b'.repeat(40))).status, 201)

  await s.api(`/api/groups/${g.id}/communications`, {
    method: 'POST',
    cookie: admin.cookie,
    body: { format: 'post', title: 'Concierto', body: 'Sábado 20:00' },
  })
  assert.ok(
    await wait(() => fcmReceived.filter((m) => m.msg.token.startsWith('live-')).length >= 1),
    'FCM recibió el mensaje',
  )
  const m = fcmReceived.find((x) => x.msg.token.startsWith('live-'))
  assert.equal(m.url, '/v1/projects/legato-test/messages:send')
  assert.equal(m.auth, 'Bearer tok-123')
  assert.equal(m.msg.notification.title, 'Concierto')
  assert.equal(m.msg.data.link, `/groups/${g.id}/communications`)
  await new Promise((r) => setTimeout(r, 300))
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: mus.cookie })).json.data.pushDevices,
    1,
    'el token UNREGISTERED se elimina',
  )
})
