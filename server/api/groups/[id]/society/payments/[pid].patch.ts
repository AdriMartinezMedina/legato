import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const p = one(
    'SELECT * FROM society_payments WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'pid')!,
    m.group_id,
  )
  if (!p) throw createError({ statusCode: 404, statusMessage: 'Cobro no encontrado' })
  const b = await parseBody(
    event,
    z.object({
      status: z.enum(['pending', 'paid', 'failed', 'cancelled']),
      method: z.enum(['sepa', 'transfer', 'bizum', 'cash']).optional(),
    }),
  )
  if (p.status === 'remitted')
    throw createError({
      statusCode: 409,
      statusMessage: 'El cobro está en una remesa; liquida la remesa',
    })
  run(
    'UPDATE society_payments SET status = ?, method = ?, paid_at = ? WHERE id = ?',
    b.status,
    b.method ?? p.method,
    b.status === 'paid' ? new Date().toISOString() : null,
    p.id,
  )
  logSociety(m.group_id, p.society_member_id, 'cobro', `${p.concept}: ${b.status}`)
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'society.payment.update',
    entity: 'society_payment',
    entityId: p.id,
    summary: `Cobro ${b.status}: ${p.concept} (${fmtMoney(p.amount_cents / 100)})`,
    before: pick(p, ['status', 'method']),
    after: { status: b.status, method: b.method ?? p.method },
  })
  return { data: { id: p.id, status: b.status } }
})
