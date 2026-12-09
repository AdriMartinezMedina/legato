import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      name: z.string().trim().min(2).max(80),
      amountCents: z.number().int().min(1).max(10_000_000),
      interval: z.enum(['year', 'quarter', 'month']),
    }),
  )
  const id = uid()
  run(
    'INSERT INTO fee_plans (id, group_id, name, amount_cents, interval) VALUES (?,?,?,?,?)',
    id,
    m.group_id,
    b.name,
    b.amountCents,
    b.interval,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.plan.create',
    entity: 'fee_plan',
    entityId: id,
    summary: `Plan de cuota creado: ${b.name} (${fmtMoney(b.amountCents / 100)})`,
    after: { name: b.name, amount_cents: b.amountCents, interval: b.interval },
  })
  setResponseStatus(event, 201)
  return { data: { id } }
})
