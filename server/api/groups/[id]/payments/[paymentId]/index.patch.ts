export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Payments')
  const paymentId = getRouterParam(event, 'paymentId')!
  const b = await parseBody(event, paymentUpdateSchema)
  const prev = one(
    'SELECT status, method, concept, amount, currency FROM payments WHERE id = ? AND group_id = ?',
    paymentId,
    m.group_id,
  )
  const r = run(
    `UPDATE payments SET status = ?, method = COALESCE(?, method),
                 paid_at = CASE WHEN ? = 'paid' THEN datetime('now') ELSE NULL END
                 WHERE id = ? AND group_id = ?`,
    b.status,
    b.method ?? null,
    b.status,
    paymentId,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Pago no encontrado' })
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'payment.update',
    entity: 'payment',
    entityId: paymentId,
    summary: `Movimiento ${b.status}: ${prev!.concept} (${fmtMoney(prev!.amount, prev!.currency)})`,
    before: pick(prev, ['status', 'method']),
    after: { status: b.status, method: b.method ?? prev!.method },
  })
  return { data: { ok: true } }
})
