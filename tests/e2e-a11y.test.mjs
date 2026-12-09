import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { chromium, devices } from 'playwright'
import { AxeBuilder } from '@axe-core/playwright'
import { startServer } from './helpers.mjs'

// Accesibilidad (WCAG 2.1 A/AA con axe-core): todas las páginas, en claro y oscuro, escritorio y móvil,
// sin violaciones graves ni críticas. También se revisan los diálogos principales abiertos.
let s, browser, admin, musician, gid, eid, username, oauthQuery
before(async () => {
  s = await startServer({ port: 3943, name: 'e2e-a11y' })
  browser = await chromium.launch()
  admin = await s.user('Marta')
  musician = await s.user('Luis')
  const g = await s.group(admin, 'Banda de Accesibilidad')
  gid = g.id
  await g.join(musician, 'trompeta')
  const instruments = (await s.api('/api/instruments')).json.data
  for (let i = 0; i < 4; i++) await g.join(await s.user(`Musico${i}`), instruments[i].id)
  const post = (path, body, cookie = admin.cookie) =>
    s.api(`/api/groups/${gid}${path}`, { method: 'POST', cookie, body })
  eid = (
    await post('/events', {
      type: 'performance',
      title: 'Concierto de prueba',
      startsAt: s.madridIn(48),
      locality: 'Teatro',
      questions: [{ block: 'confirm', title: 'Menú', options: ['Carne', 'Pescado'] }],
    })
  ).json.data.ids[0]
  await post('/events', { type: 'practice', title: 'Ensayo', startsAt: s.madridIn(24) })
  await post('/repertoire', { title: 'Marcha', composer: 'Anónimo' })
  await post('/communications', {
    format: 'survey',
    title: 'Fecha',
    options: ['Sábado', 'Domingo'],
  })
  await post('/communications', { format: 'post', title: 'Aviso', body: 'Texto del aviso' })
  await post('/payments', { type: 'expense', concept: 'Partituras', amount: 20 })
  await post('/inventory', { category: 'Instrumentos', name: 'Tuba', serial: 'T-1' })
  await post('/offers', { title: 'Buscamos trompa', instrumentId: 'trompa' })
  await post('/society/plans', { name: 'Socio anual', amountCents: 6000, interval: 'year' })
  await post('/society/members', { fullName: 'Socia Pérez', email: 'socia@t.es' })
  await s.api(`/api/groups/${gid}/society/settings`, {
    method: 'PUT',
    cookie: admin.cookie,
    body: { publicSignup: true, welcome: 'Bienvenida' },
  })
  username = (await s.api(`/api/groups/${gid}`, { cookie: admin.cookie })).json.data.username
  const client = await s.api('/oauth/register', {
    method: 'POST',
    body: { client_name: 'Cliente de prueba', redirect_uris: ['http://127.0.0.1:9/cb'] },
  })
  oauthQuery = new URLSearchParams({
    response_type: 'code',
    client_id: client.json.client_id,
    redirect_uri: 'http://127.0.0.1:9/cb',
    code_challenge: 'abc123abc123abc123abc123abc123abc123abc123a',
    code_challenge_method: 'S256',
    scope: 'public-api:read',
    state: 'x',
  })
})
after(async () => {
  await browser?.close()
  s?.stop()
})

const pages = () => ({
  anon: [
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
    `/s/${username}`,
  ],
  admin: [
    '/',
    '/welcome',
    '/account',
    '/notifications',
    `/oauth/authorize?${oauthQuery}`,
    `/groups/${gid}`,
    `/groups/${gid}/events/${eid}`,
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
  ],
  musician: ['/offers', '/portal', `/groups/${gid}`, `/groups/${gid}/events/${eid}`],
})

// Acciones que abren diálogos o pestañas antes de analizar
const extras = () => [
  { path: `/groups/${gid}`, label: 'diálogo Nuevo evento', button: 'Nuevo evento' },
  { path: `/groups/${gid}/events/${eid}`, label: 'pestaña Plano', tab: 'Plano' },
  { path: `/groups/${gid}/members`, label: 'diálogo Permisos', button: 'Permisos' },
  { path: `/groups/${gid}/society`, label: 'pestaña Cobros', tab: 'Cobros y remesas' },
]

async function scan(page, label) {
  const r = await new AxeBuilder({ page })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'])
    .analyze()
  return r.violations
    .filter((v) => v.impact === 'serious' || v.impact === 'critical')
    .map(
      (v) =>
        `${label}: ${v.id} (${v.impact}) → ${v.nodes
          .map((n) => n.target.join(' '))
          .slice(0, 3)
          .join(' | ')}`,
    )
}

async function context(profile, scheme, who) {
  const ctx = await browser.newContext({ ...profile, colorScheme: scheme, locale: 'es-ES' })
  if (who) {
    const [name, value] = who.cookie.split('=')
    await ctx.addCookies([{ name, value, url: s.base }])
  }
  return ctx
}

const profiles = {
  escritorio: { viewport: { width: 1280, height: 800 } },
  móvil: devices['iPhone 13'],
}

for (const [pname, profile] of Object.entries(profiles)) {
  for (const scheme of ['light', 'dark']) {
    test(`accesibilidad ${pname} (${scheme === 'light' ? 'claro' : 'oscuro'}): sin violaciones graves`, async () => {
      const found = []
      const list = pages()
      for (const [role, who] of [
        ['anon', null],
        ['admin', admin],
        ['musician', musician],
      ]) {
        const ctx = await context(profile, scheme, who)
        for (const path of list[role]) {
          const page = await ctx.newPage()
          await page.goto(s.base + path, { waitUntil: 'networkidle' })
          found.push(...(await scan(page, `${role} ${path}`)))
          await page.close()
        }
        if (role === 'admin') {
          for (const x of extras()) {
            const page = await ctx.newPage()
            await page.goto(s.base + x.path, { waitUntil: 'networkidle' })
            const target = x.tab
              ? page.getByRole('tab', { name: x.tab })
              : page.getByRole('button', { name: x.button })
            await target.first().click()
            await page.waitForTimeout(300)
            found.push(...(await scan(page, `${x.path} (${x.label})`)))
            await page.close()
          }
        }
        await ctx.close()
      }
      assert.deepEqual(found, [], found.join('\n'))
    })
  }
}
