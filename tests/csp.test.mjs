import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { startServer } from './helpers.mjs'

let s, browser, admin, gid, eid
before(async () => {
  s = await startServer({ port: 3950, name: 'csp' })
  browser = await chromium.launch()
  admin = await s.user('Clara')
  const g = await s.group(admin, 'Banda CSP')
  gid = g.id
  eid = (
    await s.api(`/api/groups/${gid}/events`, {
      method: 'POST',
      cookie: admin.cookie,
      body: { type: 'performance', title: 'Concierto', startsAt: '2030-06-01T20:00:00' },
    })
  ).json.data.ids[0]
})
after(async () => {
  await browser?.close()
  s?.stop()
})

const directives = (h) =>
  Object.fromEntries(
    h.split(';').map((d) => {
      const [k, ...v] = d.trim().split(/\s+/)
      return [k, v]
    }),
  )

test('las páginas llevan una CSP estricta con nonce distinto en cada petición', async () => {
  const a = await fetch(`${s.base}/login`)
  const b = await fetch(`${s.base}/login`)
  const csp = a.headers.get('content-security-policy')
  assert.ok(csp, 'falta la CSP')
  const d = directives(csp)
  const nonce = d['script-src'].find((x) => x.startsWith("'nonce-"))
  assert.ok(nonce, 'script-src sin nonce')
  assert.deepEqual(d['script-src'], ["'self'", nonce])
  assert.ok(!csp.includes('unsafe-eval'))
  assert.ok(!d['script-src'].includes("'unsafe-inline'"))
  assert.deepEqual(d['frame-ancestors'], ["'none'"])
  assert.deepEqual(d['object-src'], ["'none'"])
  assert.deepEqual(d['base-uri'], ["'none'"])
  assert.deepEqual(d['form-action'], ["'self'"])
  assert.notEqual(nonce, directives(b.headers.get('content-security-policy'))['script-src'][1])

  // Todos los <script> del HTML llevan el nonce de esta respuesta
  const html = await a.text()
  const value = nonce.slice(7, -1)
  const scripts = html.match(/<script\b[^>]*>/g) ?? []
  assert.ok(scripts.length >= 2, 'Nuxt debería escribir scripts')
  for (const tag of scripts) assert.ok(tag.includes(`nonce="${value}"`), tag)
  assert.ok(
    !/\son[a-z]+=/i.test(html.replace(/<script[\s\S]*?<\/script>/g, '')),
    'manejador en línea',
  )

  for (const [k, v] of Object.entries({
    'x-content-type-options': 'nosniff',
    'x-frame-options': 'DENY',
    'referrer-policy': 'strict-origin-when-cross-origin',
    'cross-origin-opener-policy': 'same-origin',
  }))
    assert.equal(a.headers.get(k), v, k)
})

test('la API responde con una CSP que no permite nada', async () => {
  const r = await fetch(`${s.base}/api/auth/me`)
  assert.equal(
    r.headers.get('content-security-policy'),
    "default-src 'none'; frame-ancestors 'none'; sandbox",
  )
  assert.equal(r.headers.get('cache-control'), 'no-store')
})

test('sin violaciones de CSP y con la app hidratada en las páginas principales', async () => {
  const ctx = await browser.newContext()
  const [cname, cvalue] = admin.cookie.split('=')
  // Las violaciones se recogen desde el primer momento, antes de que cargue la página
  await ctx.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    )
  })
  const anon = await browser.newContext()
  await anon.addInitScript(() => {
    window.__csp = []
    document.addEventListener('securitypolicyviolation', (e) =>
      window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`),
    )
  })
  await ctx.addCookies([{ name: cname, value: cvalue, url: s.base }])
  const check = async (context, path) => {
    const page = await context.newPage()
    const console = []
    page.on('console', (m) => /Content Security Policy/i.test(m.text()) && console.push(m.text()))
    await page.goto(s.base + path, { waitUntil: 'networkidle' })
    const violations = await page.evaluate(() => window.__csp)
    const hydrated = await page.evaluate(() => !!document.querySelector('#__nuxt')?.__vue_app__)
    await page.close()
    assert.deepEqual([...violations, ...console], [], `${path}: violaciones de CSP`)
    assert.ok(hydrated, `${path}: la app no se hidrató`)
  }
  for (const p of ['/login', '/register', '/pricing']) await check(anon, p)
  for (const p of [
    '/',
    '/account',
    `/groups/${gid}`,
    `/groups/${gid}/events/${eid}`,
    `/groups/${gid}/members`,
    `/groups/${gid}/society`,
  ])
    await check(ctx, p)

  // Navegación del lado del cliente: los chunks cargados después también se permiten
  const page = await ctx.newPage()
  await page.goto(`${s.base}/groups/${gid}`, { waitUntil: 'networkidle' })
  await page.click(`a[href="/groups/${gid}/repertoire"]`)
  await page.waitForURL(`**/groups/${gid}/repertoire`)
  await page.waitForLoadState('networkidle')
  assert.deepEqual(await page.evaluate(() => window.__csp), [])
  await ctx.close()
  await anon.close()
})

test('LEGATO_CSP=report-only y off', async () => {
  const ro = await startServer({ port: 3951, name: 'csp-ro', env: { LEGATO_CSP: 'report-only' } })
  try {
    const r = await fetch(`${ro.base}/login`)
    assert.equal(r.headers.get('content-security-policy'), null)
    assert.match(r.headers.get('content-security-policy-report-only'), /script-src 'self' 'nonce-/)
  } finally {
    ro.stop()
  }
  const off = await startServer({ port: 3952, name: 'csp-off', env: { LEGATO_CSP: 'off' } })
  try {
    const r = await fetch(`${off.base}/login`)
    assert.equal(r.headers.get('content-security-policy'), null)
    assert.equal(r.headers.get('x-frame-options'), 'DENY')
    assert.ok(!(await r.text()).includes('nonce='))
  } finally {
    off.stop()
  }
})
