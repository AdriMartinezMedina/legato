import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const batch = one(
    'SELECT * FROM sepa_batches WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'bid')!,
    m.group_id,
  )
  if (!batch) throw createError({ statusCode: 404, statusMessage: 'Remesa no encontrada' })
  if (batch.status === 'settled')
    throw createError({ statusCode: 409, statusMessage: 'La remesa ya está liquidada' })
  const b = await parseBody(event, z.object({ failedPaymentIds: z.array(z.string()).default([]) }))
  const failed = new Set(b.failedPaymentIds)
  const pays = all(
    `SELECT id, society_member_id, concept FROM society_payments WHERE batch_id = ? AND status = 'remitted'`,
    batch.id,
  )
  for (const id of failed)
    if (!pays.some((p) => p.id === id))
      throw createError({
        statusCode: 400,
        statusMessage: `El cobro ${id} no pertenece a la remesa`,
      })
  const now = new Date().toISOString()
  for (const p of pays) {
    const ok = !failed.has(p.id)
    run(
      'UPDATE society_payments SET status = ?, paid_at = ? WHERE id = ?',
      ok ? 'paid' : 'failed',
      ok ? now : null,
      p.id,
    )
    logSociety(
      m.group_id,
      p.society_member_id,
      'cobro',
      `${p.concept}: ${ok ? 'cobrado' : 'devuelto'}`,
    )
  }
  run(`UPDATE sepa_batches SET status = 'settled' WHERE id = ?`, batch.id)
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'society.sepa.settle',
    entity: 'sepa_batch',
    entityId: batch.id,
    summary: `Remesa ${batch.msg_id} liquidada: ${pays.length - failed.size} cobrados, ${failed.size} devueltos`,
  })
  return { data: { paid: pays.length - failed.size, failed: failed.size } }
})
