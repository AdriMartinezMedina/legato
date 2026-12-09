import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright'
import { startServer } from './helpers.mjs'

let s, browser, admin, gid, eid
before(async () => {
  s = await startServer({ port: 3942, name: 'e2e-responsive' })
  browser = await chromium.launch()
  admin = await s.user('Marta')
  const g = await s.group(admin, 'Banda Responsive con nombre largo para desbordes')
  gid = g.id
  const instruments = (await s.api('/api/instruments')).json.data
  for (let i = 0; i < 12; i++)
    await g.join(await s.user(`Musico${i}`), instruments[i % instruments.length].id)
  const ev = await s.api(`/api/groups/${gid}/events`, {
    method: 'POST',
    cookie: admin.cookie,
    body: {
      type: 'performance',
      title: 'Concierto con un título larguísimo de prueba',
      startsAt: '2030-06-01T20:00:00',
      questions: [{ block: 'confirm', title: 'Menú', options: ['Carne', 'Pescado', 'Vegano'] }],
    },
  })
  eid = ev.json.data.ids[0]
})
after(async () => {
  await browser?.close()
  s?.stop()
})

const profiles = {
  'iPhone SE (320)': {
    viewport: { width: 320, height: 568 },
    deviceScaleFactor: 2,
    isMobile: true,
    hasTouch: true,
  },
  'iPhone 13': devices['iPhone 13'],
  'Pixel 7': devices['Pixel 7'],
  iPad: devices['iPad (gen 7)'],
  Escritorio: { viewport: { width: 1280, height: 800 } },
}

const privatePaths = () => [
  '/',
  '/welcome',
  '/account',
  '/notifications',
  '/offers',
  '/portal',
  `/groups/${gid}`,
  `/groups/${gid}/members`,
  `/groups/${gid}/repertoire`,
  `/groups/${gid}/communications`,
  `/groups/${gid}/stats`,
  `/groups/${gid}/payments`,
  `/groups/${gid}/inventory`,
  `/groups/${gid}/offers`,
  `/groups/${gid}/society`,
  `/groups/${gid}/audit`,
  `/groups/${gid}/billing`,
  `/groups/${gid}/events/${eid}`,
]
const publicPaths = [
  '/login',
  '/register',
  '/forgot-password',
  `/reset-password?token=${'a'.repeat(64)}`,
  '/pricing',
  '/unsubscribe?t=x',
  '/verify-email?token=x',
  '/confirm-email?token=x',
  '/parental-consent?token=x',
  '/legal/aviso-legal',
  '/legal/privacidad',
  '/legal/cookies',
  '/legal/terminos',
  '/legal/dpa',
]

async function audit(page, path, mobile) {
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.goto(s.base + path, { waitUntil: 'networkidle' })
  await page.waitForTimeout(300)
  if (!publicPaths.includes(path))
    assert.ok(!page.url().includes('/login'), `${path}: redirigido a login (sesión no válida)`)
  assert.ok((await page.locator('main').innerText()).trim().length > 20, `${path}: página vacía`)
  const r = await page.evaluate((mobile) => {
    const vw = window.innerWidth
    const out = { overflow: document.documentElement.scrollWidth - vw, small: [], offscreen: [] }
    const inScroller = (el) => {
      for (let p = el.parentElement; p; p = p.parentElement) {
        const o = getComputedStyle(p).overflowX
        if (o === 'auto' || o === 'scroll') return true
      }
      return false
    }
    for (const el of document.querySelectorAll('body *')) {
      const cs = getComputedStyle(el)
      if (cs.display === 'none' || cs.visibility === 'hidden') continue
      const b = el.getBoundingClientRect()
      if (!b.width || !b.height) continue
      if (b.right > vw + 1 && !inScroller(el) && cs.position !== 'fixed')
        out.offscreen.push(`${el.tagName}.${el.className}`.slice(0, 60))
      const interactive = el.matches(
        'button, select, input:not([type=checkbox]):not([type=radio]):not([type=hidden])',
      )
      if (mobile && interactive && b.height < 36)
        out.small.push(
          `${el.tagName}:${(el.textContent || el.name || '').trim().slice(0, 30)} ${Math.round(b.height)}px`,
        )
    }
    out.viewportMeta = !!document.querySelector('meta[name=viewport]')
    return out
  }, mobile)
  assert.deepEqual(errors, [], `${path}: errores de JS`)
  assert.ok(r.viewportMeta, `${path}: falta meta viewport`)
  assert.ok(r.overflow <= 1, `${path}: desbordamiento horizontal de ${r.overflow}px`)
  assert.deepEqual(r.offscreen.slice(0, 5), [], `${path}: elementos fuera de pantalla`)
  assert.deepEqual(r.small.slice(0, 5), [], `${path}: objetivos táctiles < 36px`)
}

for (const [name, profile] of Object.entries(profiles)) {
  test(`responsive ${name}: páginas públicas y privadas sin desbordes`, async () => {
    const mobile = profile.viewport.width <= 640
    const anon = await browser.newContext(profile)
    for (const p of publicPaths) await audit(await anon.newPage(), p, mobile)
    await anon.close()

    const ctx = await browser.newContext(profile)
    const [cname, cvalue] = admin.cookie.split('=')
    await ctx.addCookies([{ name: cname, value: cvalue, url: s.base }])
    for (const p of privatePaths()) await audit(await ctx.newPage(), p, mobile)
    await ctx.close()
  })
}

test('móvil: el editor de plano cabe en pantalla y se puede colocar tocando', async () => {
  const ctx = await browser.newContext(devices['iPhone 13'])
  const [cname, cvalue] = admin.cookie.split('=')
  await ctx.addCookies([{ name: cname, value: cvalue, url: s.base }])
  const page = await ctx.newPage()
  await page.goto(`${s.base}/groups/${gid}/events/${eid}`, { waitUntil: 'networkidle' })
  // El plano vive en su propia pestaña del detalle del evento
  await page.getByRole('tab', { name: 'Plano' }).tap()
  const stage = page.getByTestId('stage')
  await stage.scrollIntoViewIfNeeded()
  const box = await stage.boundingBox()
  assert.ok(box.x >= 0 && box.x + box.width <= 391, 'el escenario cabe en el ancho del móvil')
  await page.getByRole('button', { name: 'Proponer disposición' }).tap()
  await page.waitForFunction(() => document.querySelectorAll('.dot.movable').length > 0)
  assert.ok((await page.locator('.dot.movable').count()) > 0)
  await ctx.close()
})

test('móvil: manifest y service worker disponibles para instalar la PWA', async () => {
  const ctx = await browser.newContext(devices['Pixel 7'])
  const page = await ctx.newPage()
  await page.goto(s.base + '/login', { waitUntil: 'load' })
  const m = await (await page.request.get(s.base + '/manifest.webmanifest')).json()
  assert.equal(m.display, 'standalone')
  assert.ok(m.icons.some((i) => i.sizes === '512x512'))
  const sw = await page.evaluate(async () => {
    await navigator.serviceWorker.ready
    return !!(await navigator.serviceWorker.getRegistration())
  })
  assert.ok(sw)
  await ctx.close()
})
