// Capturas de todas las páginas en escritorio, tablet y móvil, en modo claro y oscuro y, donde cambia, por rol.
// Requiere un servidor con los datos de ejemplo (npm run seed) y Chromium de Playwright.
//
// Uso: node scripts/screenshots.mjs [--base URL] [--out DIR] [--webp] [--only a,b] [--schemes light,dark]
//                                   [--viewports desktop,tablet,mobile] [--no-mutate] [--max-width N]
//   --base       URL del servidor (por defecto http://localhost:3000)
//   --out        carpeta de salida (por defecto docs/screenshots/current)
//   --webp       guarda en WebP (para README y portfolio); sin él, PNG
//   --only       solo las capturas con esos nombres (p. ej. group-home,event-admin)
//   --no-mutate  no registra el cliente OAuth de prueba (para usarlo contra una instalación real)
//   --max-width  reduce las imágenes más anchas (por defecto 1600 px)
//   --full       captura la página entera (por defecto, solo la primera pantalla y media)
//
// Usuarios del seed (contraseña legato-demo): admin@legato.demo (administradora), luis@legato.demo
// (músico, y socio vinculado: ve /portal).
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { chromium } from 'playwright'

const args = process.argv.slice(2)
const flag = (name) => args.includes(`--${name}`)
const option = (name, fallback) => {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const list = (name, fallback) => option(name, fallback).split(',').filter(Boolean)

const BASE = option('base', process.env.LEGATO_URL || 'http://localhost:3000').replace(/\/$/, '')
const OUT = option('out', 'docs/screenshots/current')
const WEBP = flag('webp')
const MUTATE = !flag('no-mutate')
const FULL = flag('full')
const MAX_WIDTH = Number(option('max-width', '1600'))
const ONLY = option('only', '') ? list('only', '') : null
const SCHEMES = list('schemes', 'light,dark')
const PASSWORD = 'legato-demo'
const USERS = { admin: 'admin@legato.demo', musician: 'luis@legato.demo' }

const VIEWPORTS = {
  desktop: { width: 1440, height: 900, deviceScaleFactor: 1, isMobile: false, hasTouch: false },
  tablet: { width: 834, height: 1194, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
  mobile: { width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
}
const SELECTED_VIEWPORTS = list('viewports', 'desktop,tablet,mobile')

mkdirSync(OUT, { recursive: true })

async function api(path, { method = 'GET', body, cookie } = {}) {
  const res = await fetch(BASE + path, {
    method,
    headers: {
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const json = await res.json().catch(() => ({}))
  if (res.status >= 300) throw new Error(`${method} ${path} -> ${res.status}`)
  return { json, cookie: res.headers.get('set-cookie')?.split(';')[0] }
}
const login = async (email) =>
  (await api('/api/auth/login', { method: 'POST', body: { email, password: PASSWORD } })).cookie

// --- Datos que necesitan las rutas ---
const cookies = { admin: await login(USERS.admin), musician: await login(USERS.musician) }
const group = (await api('/api/groups', { cookie: cookies.admin })).json.data[0]
const gid = group.id
const groupInfo = (await api(`/api/groups/${gid}`, { cookie: cookies.admin })).json.data
const events = (await api(`/api/groups/${gid}/events`, { cookie: cookies.admin })).json.data
const event =
  events.find((e) => e.type === 'performance' && !e.cancelledAt) ??
  events.find((e) => !e.cancelledAt)
let oauthPath = null
if (MUTATE) {
  const redirect = 'http://localhost:7777/callback'
  const res = await fetch(`${BASE}/oauth/register`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ client_name: 'Asistente de IA', redirect_uris: [redirect] }),
  })
  const client = await res.json().catch(() => ({}))
  if (client.client_id)
    oauthPath =
      `/oauth/authorize?response_type=code&client_id=${client.client_id}` +
      `&redirect_uri=${encodeURIComponent(redirect)}&code_challenge=abc123abc123abc123abc123abc123abc123abc123a` +
      `&code_challenge_method=S256&scope=public-api:read&state=x`
}

const g = (p = '') => `/groups/${gid}${p}`
const clickText = (text) => async (page) => {
  await page
    .getByRole('tab', { name: text })
    .or(page.getByRole('button', { name: text }))
    .first()
    .click()
  await page.waitForTimeout(500)
}

/** name, path, role (anon/admin/musician), action opcional antes de capturar */
const SHOTS = [
  { name: 'login', path: '/login', role: 'anon' },
  { name: 'register', path: '/register', role: 'anon' },
  { name: 'pricing', path: '/pricing', role: 'anon' },
  { name: 'society-signup', path: `/s/${groupInfo.username}`, role: 'anon' },
  oauthPath && { name: 'oauth-authorize', path: oauthPath, role: 'admin' },
  { name: 'home', path: '/', role: 'admin' },
  { name: 'welcome', path: '/welcome', role: 'admin' },
  { name: 'account', path: '/account', role: 'admin' },
  { name: 'notifications', path: '/notifications', role: 'musician' },
  { name: 'offers', path: '/offers', role: 'musician' },
  { name: 'portal', path: '/portal', role: 'musician' },
  { name: 'group-home', path: g(), role: 'admin' },
  { name: 'group-home-musician', path: g(), role: 'musician' },
  { name: 'event-form', path: g(), role: 'admin', action: clickText('Nuevo evento') },
  event && { name: 'event-admin', path: g(`/events/${event.id}`), role: 'admin' },
  event && {
    name: 'event-stage',
    path: g(`/events/${event.id}`),
    role: 'admin',
    action: async (page) => {
      await clickText('Plano')(page)
      await page.getByRole('button', { name: 'Proponer disposición' }).click()
      await page.waitForTimeout(600)
    },
  },
  event && { name: 'event-musician', path: g(`/events/${event.id}`), role: 'musician' },
  { name: 'members', path: g('/members'), role: 'admin' },
  { name: 'repertoire', path: g('/repertoire'), role: 'admin' },
  { name: 'repertoire-scores', path: g('/repertoire'), role: 'admin', action: clickText(/Partituras/) },
  { name: 'payments', path: g('/payments'), role: 'admin' },
  { name: 'payments-musician', path: g('/payments'), role: 'musician' },
  { name: 'billing', path: g('/billing'), role: 'admin' },
  { name: 'communications', path: g('/communications'), role: 'admin' },
  { name: 'inventory', path: g('/inventory'), role: 'admin' },
  { name: 'group-offers', path: g('/offers'), role: 'admin' },
  { name: 'society', path: g('/society'), role: 'admin' },
  { name: 'society-payments', path: g('/society'), role: 'admin', action: clickText(/Cobros/) },
  { name: 'stats', path: g('/stats'), role: 'admin' },
].filter(Boolean)

/** Convierte un PNG a WebP (y lo reduce si pasa de MAX_WIDTH) con el propio Chromium. */
async function toWebp(browser, png) {
  const page = await browser.newPage()
  const dataUrl = await page.evaluate(
    async ([b64, max]) => {
      const img = new Image()
      img.src = `data:image/png;base64,${b64}`
      await img.decode()
      const scale = Math.min(1, max / img.naturalWidth)
      const canvas = document.createElement('canvas')
      canvas.width = Math.round(img.naturalWidth * scale)
      canvas.height = Math.round(img.naturalHeight * scale)
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
      return canvas.toDataURL('image/webp', 0.86)
    },
    [png.toString('base64'), MAX_WIDTH],
  )
  await page.close()
  return Buffer.from(dataUrl.split(',')[1], 'base64')
}

async function settle(page) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.evaluate(() => document.fonts?.ready).catch(() => {})
  await page.waitForTimeout(500)
}

const browser = await chromium.launch()
const shots = ONLY ? SHOTS.filter((s) => ONLY.includes(s.name)) : SHOTS
for (const vpName of SELECTED_VIEWPORTS) {
  const vp = VIEWPORTS[vpName]
  for (const scheme of SCHEMES) {
    console.log(`${vpName} · ${scheme}`)
    const contexts = {}
    for (const role of ['anon', 'admin', 'musician']) {
      contexts[role] = await browser.newContext({
        viewport: { width: vp.width, height: vp.height },
        deviceScaleFactor: vp.deviceScaleFactor,
        isMobile: vp.isMobile,
        hasTouch: vp.hasTouch,
        colorScheme: scheme,
        locale: 'es-ES',
        timezoneId: 'Europe/Madrid',
        serviceWorkers: 'block',
      })
      if (cookies[role]) {
        const [name, value] = cookies[role].split('=')
        await contexts[role].addCookies([{ name, value, url: BASE }])
      }
    }
    for (const shot of shots) {
      const page = await contexts[shot.role].newPage()
      try {
        await page.goto(BASE + shot.path, { waitUntil: 'load' })
        await settle(page)
        if (shot.action) {
          await shot.action(page)
          await settle(page)
        }
        const height = await page.evaluate(() => document.documentElement.scrollHeight)
        const png = await page.screenshot({
          fullPage: true,
          clip: FULL
            ? undefined
            : { x: 0, y: 0, width: vp.width, height: Math.min(height, Math.round(vp.height * 1.5)) },
          animations: 'disabled',
        })
        const file = join(OUT, `${shot.name}-${vpName}-${scheme}.${WEBP ? 'webp' : 'png'}`)
        writeFileSync(file, WEBP ? await toWebp(browser, png) : png)
        console.log(`  ✓ ${file}`)
      } catch (e) {
        console.log(`  ✗ ${shot.name}: ${e.message.split('\n')[0]}`)
      } finally {
        await page.close()
      }
    }
    for (const c of Object.values(contexts)) await c.close()
  }
}
await browser.close()
