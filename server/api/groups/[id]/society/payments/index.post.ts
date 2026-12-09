import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      memberId: z.string(),
      concept: z.string().trim().min(2).max(140),
      amountCents: z.number().int().min(1).max(100_000_000),
      method: z.enum(['transfer', 'bizum', 'cash']).default('cash'),
      dueDate: z.string().optional(),
      paid: z.boolean().default(false),
    }),
  )
  const s = loadSocio(m.group_id, b.memberId)
  if (b.dueDate && !isoDate(b.dueDate))
    throw createError({ statusCode: 400, statusMessage: 'Fecha no válida' })
  const id = uid()
  run(
    `INSERT INTO society_payments (id, group_id, society_member_id, concept, amount_cents, method, status, due_date, paid_at) VALUES (?,?,?,?,?,?,?,?,?)`,
    id,
    m.group_id,
    s.id,
    b.concept,
    b.amountCents,
    b.method,
    b.paid ? 'paid' : 'pending',
    b.dueDate ?? today(),
    b.paid ? new Date().toISOString() : null,
  )
  logSociety(m.group_id, s.id, 'cobro', `${b.concept} (${(b.amountCents / 100).toFixed(2)} €)`)
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'society.payment.create',
    entity: 'society_payment',
    entityId: id,
    summary: `Cobro creado a ${s.full_name}: ${b.concept} (${fmtMoney(b.amountCents / 100)})`,
    after: { concept: b.concept, amount_cents: b.amountCents, method: b.method, paid: b.paid },
  })
  setResponseStatus(event, 201)
  return { data: { id } }
})
