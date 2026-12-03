import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requireOwner(event)
  const { interval } = await parseBody(event, z.object({ interval: z.enum(['year', 'month']) }))
  const members = activeMembers(m.group_id)
  const q = quote(members)
  if (q.free)
    throw createError({
      statusCode: 400,
      statusMessage: `Hasta ${FREE_LIMIT} miembros no se necesita plan de pago`,
    })
  if (q.custom)
    throw createError({
      statusCode: 409,
      statusMessage: 'Para más de 300 miembros contacta con nosotros',
    })
  const amount = interval === 'year' ? q.yearly! : q.monthly!
  const base = (process.env.LEGATO_BASE_URL || `http://${getRequestHost(event)}`).replace(/\/$/, '')
  const gid = m.group_id
  const group = one('SELECT display_name AS n FROM groups WHERE id = ?', gid)!
  const sub = one('SELECT stripe_customer FROM subscriptions WHERE group_id = ?', gid)

  const params: Record<string, string> = {
    mode: 'subscription',
    'line_items[0][quantity]': '1',
    'line_items[0][price_data][currency]': 'eur',
    'line_items[0][price_data][unit_amount]': String(amount),
    'line_items[0][price_data][recurring][interval]': interval,
    'line_items[0][price_data][product_data][name]': `Legato · ${group.n} (hasta ${q.tierMax} miembros)`,
    success_url: `${base}/groups/${gid}/billing?checkout=ok`,
    cancel_url: `${base}/groups/${gid}/billing?checkout=cancelled`,
    client_reference_id: gid,
    'metadata[groupId]': gid,
    'metadata[tierMax]': String(q.tierMax),
    'metadata[interval]': interval,
    'subscription_data[metadata][groupId]': gid,
  }
  if (sub?.stripe_customer) params.customer = sub.stripe_customer

  // El crédito de referidos se aplica como descuento único, sin superar el precio.
  const credit = Math.min(availableCredit(gid), amount)
  if (credit > 0) {
    const coupon = await stripe('coupons', {
      amount_off: String(credit),
      currency: 'eur',
      duration: 'once',
      name: 'Crédito de referidos',
    })
    params['discounts[0][coupon]'] = coupon.id
    params['metadata[creditCents]'] = String(credit)
  }
  const session = await stripe('checkout/sessions', params)
  return { data: { url: session.url, id: session.id, amount, creditCents: credit } }
})
