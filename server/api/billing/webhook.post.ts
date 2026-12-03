const isoFromUnix = (s: unknown) =>
  typeof s === 'number' ? new Date(s * 1000).toISOString() : null

// Webhook de Stripe: la firma HMAC es la única autenticación; los eventos repetidos se ignoran.
export default defineEventHandler(async (event) => {
  const secret = process.env.STRIPE_WEBHOOK_SECRET
  if (!secret)
    throw createError({ statusCode: 503, statusMessage: 'La facturación no está configurada' })
  const raw = (await readRawBody(event, 'utf8')) ?? ''
  if (!verifyStripeSignature(raw, getHeader(event, 'stripe-signature'), secret)) {
    throw createError({ statusCode: 400, statusMessage: 'Firma no válida' })
  }
  let evt: any
  try {
    evt = JSON.parse(raw)
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'JSON no válido' })
  }
  if (!evt?.id || !evt?.type)
    throw createError({ statusCode: 400, statusMessage: 'Evento no válido' })
  if (one('SELECT 1 FROM stripe_events WHERE id = ?', evt.id))
    return { received: true, duplicate: true }

  const obj = evt.data?.object ?? {}
  const groupOf = (o: any) =>
    o.metadata?.groupId ||
    o.client_reference_id ||
    one(
      'SELECT group_id AS g FROM subscriptions WHERE stripe_subscription = ?',
      o.subscription ?? o.id,
    )?.g

  if (evt.type === 'checkout.session.completed') {
    const gid = groupOf(obj)
    if (gid && one('SELECT 1 FROM groups WHERE id = ?', gid)) {
      const tierMax = Number(obj.metadata?.tierMax) || null
      const interval = obj.metadata?.interval === 'month' ? 'month' : 'year'
      run(
        `INSERT INTO subscriptions (group_id, status, interval, tier_max, stripe_customer, stripe_subscription)
           VALUES (?, 'active', ?, ?, ?, ?)
           ON CONFLICT(group_id) DO UPDATE SET status = 'active', interval = excluded.interval, tier_max = excluded.tier_max,
             stripe_customer = excluded.stripe_customer, stripe_subscription = excluded.stripe_subscription, trial_ends_at = NULL,
             updated_at = datetime('now')`,
        gid,
        interval,
        tierMax,
        obj.customer ?? null,
        obj.subscription ?? null,
      )
      const credit = Number(obj.metadata?.creditCents) || 0
      if (credit > 0) consumeCredit(gid, credit)
      rewardReferral(gid)
    }
  } else if (
    evt.type === 'customer.subscription.updated' ||
    evt.type === 'customer.subscription.deleted'
  ) {
    const gid = groupOf(obj)
    if (gid) {
      const status = evt.type.endsWith('deleted')
        ? 'canceled'
        : ['active', 'trialing'].includes(obj.status)
          ? 'active'
          : obj.status === 'past_due'
            ? 'past_due'
            : 'canceled'
      run(
        `UPDATE subscriptions SET status = ?, current_period_end = COALESCE(?, current_period_end), updated_at = datetime('now') WHERE group_id = ?`,
        status,
        isoFromUnix(obj.current_period_end),
        gid,
      )
    }
  } else if (evt.type === 'invoice.payment_failed') {
    const gid = groupOf(obj)
    if (gid)
      run(
        `UPDATE subscriptions SET status = 'past_due', updated_at = datetime('now') WHERE group_id = ?`,
        gid,
      )
  }
  run('INSERT INTO stripe_events (id) VALUES (?)', evt.id)
  return { received: true }
})
