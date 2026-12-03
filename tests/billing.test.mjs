import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
import { createHmac } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { startServer } from './helpers.mjs'

const WH = 'whsec_e2e'
let s, stripeMock, db
const calls = []
let seq = 0

before(async () => {
  stripeMock = http.createServer((req, res) => {
    let raw = ''
    req.on('data', (d) => (raw += d))
    req.on('end', () => {
      const body = Object.fromEntries(new URLSearchParams(raw))
      calls.push({ path: req.url, auth: req.headers.authorization, body })
      res.setHeader('content-type', 'application/json')
      if (req.url.startsWith('/fail')) {
        res.statusCode = 400
        return res.end('{"error":"sk_secret_detail"}')
      }
      const id = `${req.url.split('/').pop()}_${++seq}`
      res.end(JSON.stringify({ id, url: `https://stripe.test/${id}` }))
    })
  })
  await new Promise((r) => stripeMock.listen(3925, r))
  s = await startServer({
    port: 3924,
    name: 'billing',
    env: {
      STRIPE_SECRET_KEY: 'sk_test_x',
      STRIPE_WEBHOOK_SECRET: WH,
      STRIPE_API_BASE: 'http://localhost:3925',
      LEGATO_REGISTER_LIMIT: '1000',
      LEGATO_BASE_URL: 'https://legato.test',
    },
  })
  db = new DatabaseSync('./data/test-billing.db')
})
after(() => {
  s?.stop()
  stripeMock?.close()
  db?.close()
})

const webhook = (evt, { secret = WH, ts = Math.floor(Date.now() / 1000), raw } = {}) => {
  const payload = raw ?? JSON.stringify(evt)
  const sig = createHmac('sha256', secret).update(`${ts}.${payload}`).digest('hex')
  return s.api('/api/billing/webhook', {
    method: 'POST',
    body: payload,
    headers: { 'stripe-signature': `t=${ts},v1=${sig}` },
  })
}
let evtN = 0
const completed = (gid, over = {}) => ({
  id: `evt_${++evtN}`,
  type: 'checkout.session.completed',
  data: {
    object: {
      client_reference_id: gid,
      customer: 'cus_1',
      subscription: `sub_${gid}`,
      metadata: { groupId: gid, tierMax: '40', interval: 'year', ...over },
    },
  },
})

/** Grupo con `n` miembros activos (admin + marcadores) y su propietario. */
async function groupOf(n, name = 'Banda') {
  const owner = await s.user('Own')
  const g = await s.group(owner, name)
  for (let i = 1; i < n; i++) {
    const r = await s.api(`/api/groups/${g.id}/members`, {
      method: 'POST',
      cookie: owner.cookie,
      body: { displayName: `M${i}` },
    })
    assert.equal(r.status, 200, `miembro ${i + 1}: ${JSON.stringify(r.json)}`)
  }
  return { owner, g }
}
const addOne = (owner, g, name = 'Extra') =>
  s.api(`/api/groups/${g.id}/members`, {
    method: 'POST',
    cookie: owner.cookie,
    body: { displayName: name },
  })
const billing = (owner, g) =>
  s.api(`/api/groups/${g.id}/billing`, { cookie: owner.cookie }).then((r) => r.json.data)

test('precios públicos y validación', async () => {
  const r = await s.api('/api/pricing?members=30')
  assert.equal(r.status, 200)
  assert.equal(r.json.data.quote.yearly, 9900)
  assert.equal(r.json.data.freeLimit, 20)
  assert.equal(r.json.data.tiers.length, 4)
  assert.equal((await s.api('/api/pricing?members=20')).json.data.quote.free, true)
  assert.equal((await s.api('/api/pricing?members=301')).json.data.quote.custom, true)
  for (const bad of ['abc', '-1', '1.5', '999999'])
    assert.equal((await s.api('/api/pricing?members=' + bad)).status, 400, bad)
  assert.equal((await s.api('/api/pricing')).json.data.quote, undefined)
  assert.equal((await fetch(s.base + '/pricing')).status, 200) // la página es pública
})

test('hasta 20 miembros es gratis; superarlo abre una prueba y después exige plan', async () => {
  const { owner, g } = await groupOf(20)
  let b = await billing(owner, g)
  assert.equal(b.plan, 'free')
  assert.equal(b.covered, true)
  assert.equal((await addOne(owner, g)).status, 200) // 21.º: arranca la prueba
  b = await billing(owner, g)
  assert.equal(b.plan, 'trial')
  assert.ok(b.trialEndsAt)
  const days = (Date.parse(b.trialEndsAt.replace(' ', 'T') + 'Z') - Date.now()) / 86400e3
  assert.ok(days > 29 && days <= 30, String(days))
  assert.equal((await addOne(owner, g)).status, 200)

  // caduca la prueba
  db.prepare(
    `UPDATE subscriptions SET trial_ends_at = datetime('now','-1 day') WHERE group_id = ?`,
  ).run(g.id)
  assert.equal((await billing(owner, g)).plan, 'unpaid')
  const blocked = await addOne(owner, g)
  assert.equal(blocked.status, 402)
  const joiner = await s.user('Nuevo')
  assert.equal(
    (
      await s.api('/api/groups/join', {
        method: 'POST',
        cookie: joiner.cookie,
        body: { code: g.code },
      })
    ).status,
    402,
  )
  assert.equal((await s.api(`/api/groups/${g.id}`, { cookie: joiner.cookie })).status, 403) // no entró
  // los miembros actuales siguen funcionando
  assert.equal((await s.api(`/api/groups/${g.id}/events`, { cookie: owner.cookie })).status, 200)
})

test('checkout: solo el propietario, importes por tramo y proveedor simulado', async () => {
  const { owner, g } = await groupOf(25)
  const mus = await s.user('Mus')
  await s.api('/api/groups/join', { method: 'POST', cookie: mus.cookie, body: { code: g.code } })
  const pay = (cookie, body) =>
    s.api(`/api/groups/${g.id}/billing/checkout`, { method: 'POST', cookie, body })

  assert.equal((await pay(undefined, { interval: 'year' })).status, 401)
  assert.equal((await pay(mus.cookie, { interval: 'year' })).status, 403)
  assert.equal((await s.api(`/api/groups/${g.id}/billing`, { cookie: mus.cookie })).status, 403)
  assert.equal((await pay(owner.cookie, { interval: 'week' })).status, 400)
  assert.equal((await pay(owner.cookie, {})).status, 400)

  const before = calls.length
  const y = await pay(owner.cookie, { interval: 'year' })
  assert.equal(y.status, 200)
  assert.match(y.json.data.url, /^https:\/\/stripe\.test\/sessions_/)
  assert.equal(y.json.data.amount, 9900)
  const sent = calls.slice(before).find((c) => c.path === '/v1/checkout/sessions')
  assert.equal(sent.auth, 'Bearer sk_test_x')
  assert.equal(sent.body.mode, 'subscription')
  assert.equal(sent.body['line_items[0][price_data][unit_amount]'], '9900')
  assert.equal(sent.body['line_items[0][price_data][recurring][interval]'], 'year')
  assert.equal(sent.body['line_items[0][price_data][currency]'], 'eur')
  assert.equal(sent.body['metadata[groupId]'], g.id)
  assert.equal(sent.body['metadata[tierMax]'], '40')
  assert.equal(sent.body.success_url, `https://legato.test/groups/${g.id}/billing?checkout=ok`)
  assert.equal(sent.body['discounts[0][coupon]'], undefined)
  assert.equal((await pay(owner.cookie, { interval: 'month' })).json.data.amount, 990)

  // un grupo gratuito no necesita checkout, y sin cliente no hay portal
  const small = await groupOf(3)
  assert.equal(
    (
      await s.api(`/api/groups/${small.g.id}/billing/checkout`, {
        method: 'POST',
        cookie: small.owner.cookie,
        body: { interval: 'year' },
      })
    ).status,
    400,
  )
  assert.equal(
    (await s.api(`/api/groups/${g.id}/billing/portal`, { method: 'POST', cookie: owner.cookie }))
      .status,
    409,
  )
})

test('webhook: firma obligatoria, idempotencia y ciclo de vida de la suscripción', async () => {
  const { owner, g } = await groupOf(21)
  assert.equal((await s.api('/api/billing/webhook', { method: 'POST', body: '{}' })).status, 400) // sin firma
  assert.equal((await webhook(completed(g.id), { secret: 'otro' })).status, 400)
  assert.equal(
    (await webhook(completed(g.id), { ts: Math.floor(Date.now() / 1000) - 3600 })).status,
    400,
  )
  assert.equal((await webhook(null, { raw: 'no-json' })).status, 400)
  assert.equal((await webhook({ nada: true })).status, 400)
  assert.notEqual((await billing(owner, g)).plan, 'active') // nada de lo anterior activó el plan

  const ev = completed(g.id)
  assert.equal((await webhook(ev)).status, 200)
  let b = await billing(owner, g)
  assert.equal(b.plan, 'active')
  assert.equal(b.tierMax, 40)
  assert.equal(b.interval, 'year')
  assert.equal(b.hasCustomer, true)
  assert.equal((await webhook(ev)).json.duplicate, true)

  // el plan cubre hasta 40: se puede llegar a 40 y no pasar
  for (let i = b.members; i < 40; i++) assert.equal((await addOne(owner, g, `P${i}`)).status, 200)
  const over = await addOne(owner, g)
  assert.equal(over.status, 402)
  assert.match(over.json.statusMessage, /40/)

  // portal de cliente
  const portal = await s.api(`/api/groups/${g.id}/billing/portal`, {
    method: 'POST',
    cookie: owner.cookie,
  })
  assert.equal(portal.status, 200)
  assert.match(portal.json.data.url, /^https:\/\/stripe\.test\//)

  // impago -> bloquea altas; recuperación -> las permite de nuevo
  await webhook({
    id: `evt_${++evtN}`,
    type: 'invoice.payment_failed',
    data: { object: { subscription: `sub_${g.id}` } },
  })
  b = await billing(owner, g)
  assert.equal(b.plan, 'past_due')
  assert.equal((await addOne(owner, g)).status, 402)
  const future = Math.floor(Date.now() / 1000) + 86400 * 30
  await webhook({
    id: `evt_${++evtN}`,
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: `sub_${g.id}`,
        status: 'active',
        current_period_end: future,
        metadata: { groupId: g.id },
      },
    },
  })
  b = await billing(owner, g)
  assert.equal(b.plan, 'active')
  assert.ok(Date.parse(b.currentPeriodEnd) > Date.now())

  // periodo vencido sin renovar = sin cobertura; cancelación = sin plan
  await webhook({
    id: `evt_${++evtN}`,
    type: 'customer.subscription.updated',
    data: {
      object: {
        id: `sub_${g.id}`,
        status: 'active',
        current_period_end: Math.floor(Date.now() / 1000) - 60,
      },
    },
  })
  assert.equal((await billing(owner, g)).covered, false)
  await webhook({
    id: `evt_${++evtN}`,
    type: 'customer.subscription.deleted',
    data: { object: { id: `sub_${g.id}` } },
  })
  assert.equal((await billing(owner, g)).plan, 'unpaid')

  // eventos de grupos inexistentes se aceptan sin efecto
  assert.equal((await webhook(completed('no-existe'))).status, 200)
  assert.equal(
    db.prepare(`SELECT COUNT(*) n FROM subscriptions WHERE group_id = 'no-existe'`).get().n,
    0,
  )
})

test('referidos: validación, recompensa al primer pago a ambas partes y crédito de un solo uso', async () => {
  const { owner: ownerA, g: A } = await groupOf(22, 'Referente')
  const codeA = (await billing(ownerA, A)).referral.code
  assert.match(codeA, /^[A-Z0-9]{8}$/)
  assert.equal((await billing(ownerA, A)).referral.code, codeA) // estable

  const u = await s.user('Nuevo')
  const create = (user, referralCode) =>
    s.api('/api/groups', {
      method: 'POST',
      cookie: user.cookie,
      body: { displayName: 'Hija', referralCode },
    })
  assert.equal((await create(u, 'NOEXISTE1')).status, 400)
  assert.equal((await create(ownerA, codeA)).status, 400) // no vale el código de la propia formación
  const created = await create(u, codeA.toLowerCase())
  assert.equal(created.status, 200)
  const B = { id: created.json.data.id }
  assert.match(created.json.data.referralCode, /^[A-Z0-9]{8}$/)
  assert.notEqual(created.json.data.referralCode, codeA)

  let ra = (await billing(ownerA, A)).referral
  assert.deepEqual([ra.invited, ra.rewarded, ra.creditCents], [1, 0, 0])

  // B paga por primera vez -> ambas formaciones reciben 50 €
  assert.equal((await webhook(completed(B.id))).status, 200)
  ra = (await billing(ownerA, A)).referral
  assert.deepEqual([ra.invited, ra.rewarded, ra.creditCents], [1, 1, 5000])
  assert.equal((await billing(u, B)).referral.creditCents, 5000)
  // repetir el pago no duplica la recompensa
  await webhook(completed(B.id))
  assert.equal((await billing(ownerA, A)).referral.creditCents, 5000)

  // A usa el crédito en su checkout: cupón de 50 € y consumo al confirmarse el pago
  const before = calls.length
  const pay = await s.api(`/api/groups/${A.id}/billing/checkout`, {
    method: 'POST',
    cookie: ownerA.cookie,
    body: { interval: 'year' },
  })
  assert.equal(pay.json.data.creditCents, 5000)
  const sent = calls.slice(before)
  assert.equal(sent.find((c) => c.path === '/v1/coupons').body.amount_off, '5000')
  const session = sent.find((c) => c.path === '/v1/checkout/sessions').body
  assert.ok(session['discounts[0][coupon]'].startsWith('coupons_'))
  assert.equal(session['metadata[creditCents]'], '5000')
  assert.equal((await billing(ownerA, A)).referral.creditCents, 5000) // aún no se ha pagado
  await webhook(completed(A.id, { creditCents: '5000' }))
  assert.equal((await billing(ownerA, A)).referral.creditCents, 0)
  const again = await s.api(`/api/groups/${A.id}/billing/checkout`, {
    method: 'POST',
    cookie: ownerA.cookie,
    body: { interval: 'year' },
  })
  assert.equal(again.json.data.creditCents, 0)
})

test('sin Stripe configurado el checkout responde 503 y el webhook no acepta nada', async () => {
  const bare = await startServer({
    port: 3926,
    name: 'billing-bare',
    env: { LEGATO_REGISTER_LIMIT: '1000' },
  })
  try {
    const o = await bare.user('Solo')
    const g = await bare.group(o)
    for (let i = 1; i < 22; i++)
      await bare.api(`/api/groups/${g.id}/members`, {
        method: 'POST',
        cookie: o.cookie,
        body: { displayName: `M${i}` },
      })
    assert.equal(
      (
        await bare.api(`/api/groups/${g.id}/billing/checkout`, {
          method: 'POST',
          cookie: o.cookie,
          body: { interval: 'year' },
        })
      ).status,
      503,
    )
    assert.equal(
      (
        await bare.api('/api/billing/webhook', {
          method: 'POST',
          body: '{}',
          headers: { 'stripe-signature': 't=1,v1=00' },
        })
      ).status,
      503,
    )
  } finally {
    bare.stop()
  }
})

test('si el proveedor falla, el checkout devuelve 502 sin filtrar detalles', async () => {
  const failing = await startServer({
    port: 3927,
    name: 'billing-fail',
    env: {
      STRIPE_SECRET_KEY: 'sk',
      STRIPE_API_BASE: 'http://localhost:3925/fail',
      LEGATO_REGISTER_LIMIT: '1000',
    },
  })
  try {
    const o = await failing.user('F')
    const fg = await failing.group(o)
    for (let i = 1; i < 22; i++)
      await failing.api(`/api/groups/${fg.id}/members`, {
        method: 'POST',
        cookie: o.cookie,
        body: { displayName: `M${i}` },
      })
    const r = await failing.api(`/api/groups/${fg.id}/billing/checkout`, {
      method: 'POST',
      cookie: o.cookie,
      body: { interval: 'year' },
    })
    assert.equal(r.status, 502)
    assert.ok(!JSON.stringify(r.json).includes('sk_secret_detail'))
  } finally {
    failing.stop()
  }
})
