export default defineEventHandler(async (event) => {
  const m = requireOwner(event)
  const sub = one('SELECT stripe_customer FROM subscriptions WHERE group_id = ?', m.group_id)
  if (!sub?.stripe_customer)
    throw createError({
      statusCode: 409,
      statusMessage: 'Todavía no hay una suscripción que gestionar',
    })
  const base = (process.env.LEGATO_BASE_URL || `http://${getRequestHost(event)}`).replace(/\/$/, '')
  const s = await stripe('billing_portal/sessions', {
    customer: sub.stripe_customer,
    return_url: `${base}/groups/${m.group_id}/billing`,
  })
  return { data: { url: s.url } }
})
