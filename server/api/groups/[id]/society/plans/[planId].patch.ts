import { z } from 'zod'

// El importe y el nombre se pueden cambiar; los cobros ya generados conservan el suyo.
export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const id = getRouterParam(event, 'planId')!
  const p = one('SELECT * FROM fee_plans WHERE id = ? AND group_id = ?', id, m.group_id)
  if (!p) throw createError({ statusCode: 404, statusMessage: 'Plan no encontrado' })
  const b = await parseBody(
    event,
    z.object({
      name: z.string().trim().min(2).max(80).optional(),
      amountCents: z.number().int().min(1).max(10_000_000).optional(),
      active: z.boolean().optional(),
    }),
  )
  run(
    'UPDATE fee_plans SET name = ?, amount_cents = ?, active = ? WHERE id = ?',
    b.name ?? p.name,
    b.amountCents ?? p.amount_cents,
    b.active === undefined ? p.active : Number(b.active),
    id,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.plan.update',
    entity: 'fee_plan',
    entityId: id,
    summary: `Plan de cuota editado: ${b.name ?? p.name}`,
    before: pick(p, ['name', 'amount_cents', 'active']),
    after: {
      name: b.name ?? p.name,
      amount_cents: b.amountCents ?? p.amount_cents,
      active: b.active === undefined ? p.active : Number(b.active),
    },
  })
  return { data: { id } }
})
