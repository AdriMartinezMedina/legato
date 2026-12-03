import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createECDH, randomBytes } from 'node:crypto'
import { chromium, devices } from 'playwright'
import { startServer } from './helpers.mjs'

const PUSH_PORT = 3966
let s, browser, push
const received = []

before(async () => {
  push = http
    .createServer((req, res) => {
      req.resume()
      req.on('end', () => {
        received.push(req.url)
        res.statusCode = 201
        res.end()
      })
    })
    .listen(PUSH_PORT)
  s = await startServer({ port: 3965, name: 'e2e-push', env: { LEGATO_PUSH_ALLOW_HTTP: '1' } })
  browser = await chromium.launch({ channel: 'chromium' }) // el headless-shell clásico deniega siempre las notificaciones
})
after(async () => {
  await browser?.close()
  s?.stop()
  push?.close()
})

async function session(profile) {
  const user = await s.user('Lola')
  const ctx = await browser.newContext(profile)
  await ctx.grantPermissions(['notifications'], { origin: s.base })
  const [name, value] = user.cookie.split('=')
  await ctx.addCookies([{ name, value, url: s.base }])
  return { user, ctx }
}

// Chromium headless no puede hablar con el servicio push de Google: se simula PushManager con claves reales
// para ejercitar la UI, la API y el envío; la recepción en el service worker se prueba aparte con CDP.
function fakePushManager({ endpoint, keys }) {
  return `(() => {
    const keys = ${JSON.stringify(keys)}, endpoint = ${JSON.stringify(endpoint)}
    let current = null
    const make = () => ({ endpoint, toJSON: () => ({ endpoint, keys }), unsubscribe: async () => { current = null; return true } })
    PushManager.prototype.subscribe = async () => (current = make())
    PushManager.prototype.getSubscription = async () => current
  })()`
}

test('push UI: activar, enviar prueba y desactivar desde Mi cuenta (iPhone y escritorio)', async () => {
  for (const profile of [devices['iPhone 13'], { viewport: { width: 1280, height: 800 } }]) {
    const { ctx } = await session(profile)
    const ecdh = createECDH('prime256v1')
    ecdh.generateKeys()
    const keys = {
      p256dh: ecdh.getPublicKey().toString('base64url'),
      auth: randomBytes(16).toString('base64url'),
    }
    await ctx.addInitScript(
      fakePushManager({
        endpoint: `http://localhost:${PUSH_PORT}/e2e-${Math.random().toString(36).slice(2)}`,
        keys,
      }),
    )
    const page = await ctx.newPage()
    await page.goto(s.base + '/account', { waitUntil: 'networkidle' })
    await page.getByTestId('push-enable').waitFor()
    await page.getByTestId('push-enable').click()
    await page.getByTestId('push-disable').waitFor()
    await page.getByText('1 dispositivo(s) registrados').waitFor()

    const before = received.length
    await page.getByRole('button', { name: 'Enviar prueba' }).click()
    await page.getByText('Prueba enviada.').waitFor()
    assert.equal(received.length, before + 1)

    await page.getByTestId('push-disable').click()
    await page.getByTestId('push-enable').waitFor()
    await page.getByText('0 dispositivo(s) registrados').waitFor()
    await ctx.close()
  }
})

test('push UI: el cierre de sesión da de baja el dispositivo', async () => {
  const { user, ctx } = await session(devices['Pixel 7'])
  const ecdh = createECDH('prime256v1')
  ecdh.generateKeys()
  await ctx.addInitScript(
    fakePushManager({
      endpoint: `http://localhost:${PUSH_PORT}/logout`,
      keys: {
        p256dh: ecdh.getPublicKey().toString('base64url'),
        auth: randomBytes(16).toString('base64url'),
      },
    }),
  )
  const page = await ctx.newPage()
  await page.goto(s.base + '/account', { waitUntil: 'networkidle' })
  await page.getByTestId('push-enable').click()
  await page.getByTestId('push-disable').waitFor()
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: user.cookie })).json.data.pushDevices,
    1,
  )
  await page.getByRole('button', { name: 'Salir' }).click()
  await page.waitForURL('**/login')
  const login = await s.api('/api/auth/login', {
    method: 'POST',
    body: { email: user.email, password: 'password1' },
  })
  assert.equal(
    (await s.api('/api/account/preferences', { cookie: login.cookie })).json.data.pushDevices,
    0,
  )
  await ctx.close()
})

test('service worker: muestra la notificación recibida y su enlace', async () => {
  const { ctx } = await session({ viewport: { width: 1280, height: 800 } })
  const page = await ctx.newPage()
  const cdp = await ctx.newCDPSession(page)
  let registrationId
  cdp.on('ServiceWorker.workerRegistrationUpdated', (e) => {
    registrationId ??= e.registrations[0]?.registrationId
  })
  await cdp.send('ServiceWorker.enable')
  await page.goto(s.base + '/login', { waitUntil: 'load' })
  await page.evaluate(() => navigator.serviceWorker.ready)
  for (let i = 0; i < 40 && !registrationId; i++) await page.waitForTimeout(50)
  assert.ok(registrationId, 'registro del service worker')
  await cdp.send('ServiceWorker.deliverPushMessage', {
    origin: s.base,
    registrationId,
    data: JSON.stringify({
      title: 'Ensayo mañana',
      body: '20:00',
      link: '/groups/x',
      tag: 'legato',
    }),
  })
  let shown = []
  for (let i = 0; i < 40 && !shown.length; i++) {
    await page.waitForTimeout(100)
    shown = await page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map((n) => ({
        title: n.title,
        body: n.body,
        link: n.data?.link,
      })),
    )
  }
  assert.deepEqual(shown, [{ title: 'Ensayo mañana', body: '20:00', link: '/groups/x' }])
  await ctx.close()
})
