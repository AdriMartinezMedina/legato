import {
  createCipheriv,
  createECDH,
  createPrivateKey,
  createSign,
  hkdfSync,
  randomBytes,
  sign,
} from 'node:crypto'
import { readFileSync } from 'node:fs'

/** Notificaciones push: Web Push estándar (VAPID + RFC 8291) para la PWA y FCM HTTP v1 para las apps nativas. */
export interface PushPayload {
  title: string
  body?: string
  link?: string
}

const b64u = (b: Buffer) => b.toString('base64url')

// ---------- VAPID ----------
let vapidCache: { publicKey: string; privateKey: string } | null = null
/** Claves VAPID de LEGATO_VAPID_PUBLIC/PRIVATE o, si no existen, generadas una vez y guardadas en la base de datos. */
export function vapidKeys() {
  if (vapidCache) return vapidCache
  const { LEGATO_VAPID_PUBLIC: pub, LEGATO_VAPID_PRIVATE: priv } = process.env
  if (pub && priv) return (vapidCache = { publicKey: pub, privateKey: priv })
  const rows = all('SELECT key, value FROM push_config')
  const get = (k: string) => rows.find((r) => r.key === k)?.value as string | undefined
  if (get('vapid_public') && get('vapid_private'))
    return (vapidCache = { publicKey: get('vapid_public')!, privateKey: get('vapid_private')! })
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  run(
    'INSERT OR IGNORE INTO push_config (key, value) VALUES (?, ?)',
    'vapid_public',
    b64u(ecdh.getPublicKey()),
  )
  run(
    'INSERT OR IGNORE INTO push_config (key, value) VALUES (?, ?)',
    'vapid_private',
    b64u(ecdh.getPrivateKey()),
  )
  const saved = all('SELECT key, value FROM push_config')
  const val = (k: string) => saved.find((r) => r.key === k)!.value as string
  return (vapidCache = { publicKey: val('vapid_public'), privateKey: val('vapid_private') })
}

function vapidAuthHeader(endpoint: string) {
  const { publicKey, privateKey } = vapidKeys()
  const pub = Buffer.from(publicKey, 'base64url')
  const key = createPrivateKey({
    key: {
      kty: 'EC',
      crv: 'P-256',
      x: b64u(pub.subarray(1, 33)),
      y: b64u(pub.subarray(33, 65)),
      d: privateKey,
    },
    format: 'jwk',
  })
  const head = b64u(Buffer.from(JSON.stringify({ typ: 'JWT', alg: 'ES256' })))
  const claims = b64u(
    Buffer.from(
      JSON.stringify({
        aud: new URL(endpoint).origin,
        exp: Math.floor(Date.now() / 1000) + 12 * 3600,
        sub: process.env.LEGATO_VAPID_SUBJECT || 'mailto:admin@legato.local',
      }),
    ),
  )
  const sig = sign('sha256', Buffer.from(`${head}.${claims}`), { key, dsaEncoding: 'ieee-p1363' })
  return `vapid t=${head}.${claims}.${b64u(sig)}, k=${publicKey}`
}

// ---------- cifrado aes128gcm (RFC 8291) ----------
export function encryptWebPush(payload: Buffer, uaPublic: string, authSecret: string) {
  const ua = Buffer.from(uaPublic, 'base64url'),
    auth = Buffer.from(authSecret, 'base64url')
  const server = createECDH('prime256v1')
  server.generateKeys()
  const serverPub = server.getPublicKey()
  const shared = server.computeSecret(ua)
  const salt = randomBytes(16)
  const prk = Buffer.from(
    hkdfSync(
      'sha256',
      shared,
      auth,
      Buffer.concat([Buffer.from('WebPush: info\0'), ua, serverPub]),
      32,
    ),
  )
  const cek = Buffer.from(
    hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16),
  )
  const nonce = Buffer.from(
    hkdfSync('sha256', prk, salt, Buffer.from('Content-Encoding: nonce\0'), 12),
  )
  const cipher = createCipheriv('aes-128-gcm', cek, nonce)
  const body = Buffer.concat([
    cipher.update(Buffer.concat([payload, Buffer.from([2])])),
    cipher.final(),
    cipher.getAuthTag(),
  ])
  const rs = Buffer.alloc(4)
  rs.writeUInt32BE(4096)
  return Buffer.concat([salt, rs, Buffer.from([serverPub.length]), serverPub, body])
}

/** Solo https hacia hosts públicos con nombre (los endpoints reales son de FCM, Mozilla, Apple, etc.): evita SSRF. */
export function assertPushEndpoint(endpoint: string) {
  const allowHttp = process.env.LEGATO_PUSH_ALLOW_HTTP === '1'
  let u: URL
  try {
    u = new URL(endpoint)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Endpoint no válido' })
  }
  const host = u.hostname
  const bad =
    u.username ||
    u.password ||
    (u.protocol !== 'https:' && !(allowHttp && u.protocol === 'http:')) ||
    (!allowHttp &&
      (host === 'localhost' ||
        /^[\d.]+$/.test(host) ||
        host.includes(':') ||
        /\.(local|internal|lan|localhost)$/.test(host) ||
        !host.includes('.')))
  if (bad)
    throw createError({ statusCode: 400, statusMessage: 'Endpoint de notificaciones no permitido' })
}

type Outcome = 'ok' | 'gone' | 'error'

async function sendWeb(sub: any, payload: PushPayload): Promise<Outcome> {
  try {
    assertPushEndpoint(sub.endpoint)
    const body = encryptWebPush(
      Buffer.from(JSON.stringify({ ...payload, tag: 'legato' })),
      sub.p256dh,
      sub.auth,
    )
    const res = await fetch(sub.endpoint, {
      method: 'POST',
      body,
      headers: {
        'content-encoding': 'aes128gcm',
        'content-type': 'application/octet-stream',
        ttl: '86400',
        urgency: 'normal',
        authorization: vapidAuthHeader(sub.endpoint),
      },
      signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) return 'ok'
    return res.status === 404 || res.status === 410 ? 'gone' : 'error'
  } catch {
    return 'error'
  }
}

// ---------- FCM (Android e iOS nativos) ----------
function fcmAccount(): any | null {
  const raw = process.env.LEGATO_FCM_SERVICE_ACCOUNT
  if (!raw) return null
  try {
    return JSON.parse(raw.trim().startsWith('{') ? raw : readFileSync(raw, 'utf8'))
  } catch {
    return null
  }
}
let fcmToken: { value: string; exp: number } | null = null
async function fcmAccessToken(acc: any) {
  if (fcmToken && fcmToken.exp > Date.now() + 60_000) return fcmToken.value
  const aud = acc.token_uri || 'https://oauth2.googleapis.com/token'
  const iat = Math.floor(Date.now() / 1000)
  const enc = (o: object) => b64u(Buffer.from(JSON.stringify(o)))
  const data = `${enc({ alg: 'RS256', typ: 'JWT' })}.${enc({ iss: acc.client_email, scope: 'https://www.googleapis.com/auth/firebase.messaging', aud, iat, exp: iat + 3600 })}`
  const assertion = `${data}.${b64u(createSign('RSA-SHA256').update(data).sign(acc.private_key))}`
  const res = await fetch(aud, {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }),
    signal: AbortSignal.timeout(10_000),
  })
  if (!res.ok) throw new Error(`FCM auth ${res.status}`)
  const j: any = await res.json()
  fcmToken = { value: j.access_token, exp: Date.now() + (j.expires_in ?? 3600) * 1000 }
  return fcmToken.value
}

async function sendFcm(sub: any, payload: PushPayload): Promise<Outcome> {
  const acc = fcmAccount()
  if (!acc) return 'error'
  try {
    const base = (process.env.LEGATO_FCM_BASE || 'https://fcm.googleapis.com').replace(/\/$/, '')
    const res = await fetch(`${base}/v1/projects/${acc.project_id}/messages:send`, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: `Bearer ${await fcmAccessToken(acc)}`,
      },
      body: JSON.stringify({
        message: {
          token: sub.endpoint,
          notification: { title: payload.title, body: payload.body },
          data: { link: payload.link ?? '' },
          android: { priority: 'HIGH', notification: { channel_id: 'default' } },
          apns: { payload: { aps: { sound: 'default' } } },
        },
      }),
      signal: AbortSignal.timeout(10_000),
    })
    if (res.ok) return 'ok'
    const text = await res.text().catch(() => '')
    return res.status === 404 || text.includes('UNREGISTERED') ? 'gone' : 'error'
  } catch {
    return 'error'
  }
}

// ---------- cola y envío ----------
export const pushStatus = () => ({ webPush: true, fcm: !!fcmAccount() })

/** Envía a todos los dispositivos del usuario. Devuelve cuántos recibieron el aviso; elimina los dispositivos dados de baja. */
export async function pushToUser(userId: string, payload: PushPayload) {
  let delivered = 0
  for (const sub of all('SELECT * FROM push_subscriptions WHERE user_id = ?', userId)) {
    const r = sub.kind === 'web' ? await sendWeb(sub, payload) : await sendFcm(sub, payload)
    if (r === 'ok') {
      delivered++
      if (sub.failures) run('UPDATE push_subscriptions SET failures = 0 WHERE id = ?', sub.id)
    } else if (r === 'gone' || sub.failures >= 4)
      run('DELETE FROM push_subscriptions WHERE id = ?', sub.id)
    else run('UPDATE push_subscriptions SET failures = failures + 1 WHERE id = ?', sub.id)
  }
  return delivered
}

/** Encola el push si el usuario lo tiene activo y algún dispositivo registrado. Devuelve true si se encoló. */
export function queuePush(userId: string, n: PushPayload) {
  const u = one('SELECT notify_push FROM users WHERE id = ?', userId)
  if (!u?.notify_push || !one('SELECT 1 AS x FROM push_subscriptions WHERE user_id = ?', userId))
    return false
  run(
    'INSERT INTO push_outbox (id, user_id, title, body, link) VALUES (?,?,?,?,?)',
    uid(),
    userId,
    n.title.slice(0, 120),
    n.body?.slice(0, 300) ?? null,
    n.link ?? null,
  )
  return true
}

let flushing = false
export async function flushPush(limit = 100) {
  if (flushing) return 0
  flushing = true
  let sent = 0
  try {
    run(
      `DELETE FROM push_outbox WHERE status IN ('sent', 'failed') AND created_at < datetime('now', '-7 days')`,
    )
    releaseStaleClaims('push_outbox')
    for (const m of all(
      `SELECT * FROM push_outbox WHERE status = 'pending' ORDER BY created_at LIMIT ?`,
      limit,
    )) {
      if (!claimOutbox('push_outbox', m.id)) continue
      const ok = await pushToUser(m.user_id, {
        title: m.title,
        body: m.body ?? undefined,
        link: m.link ?? undefined,
      })
      const hasSubs = !!one('SELECT 1 AS x FROM push_subscriptions WHERE user_id = ?', m.user_id)
      if (ok || !hasSubs) {
        run(`UPDATE push_outbox SET status = 'sent', attempts = attempts + 1 WHERE id = ?`, m.id)
        if (ok) sent++
      } else
        run(
          `UPDATE push_outbox SET attempts = attempts + 1, status = CASE WHEN attempts + 1 >= 3 THEN 'failed' ELSE 'pending' END WHERE id = ?`,
          m.id,
        )
    }
  } finally {
    flushing = false
  }
  return sent
}
