export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Payments')
  const paymentId = getRouterParam(event, 'paymentId')!
  const b = await parseBody(event, paymentUpdateSchema)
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
  return { data: { ok: true } }
})
