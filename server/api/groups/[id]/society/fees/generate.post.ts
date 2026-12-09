import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(event, z.object({ period: z.string(), dueDate: z.string() }))
  const interval = periodInterval(b.period)
  if (!interval)
    throw createError({
      statusCode: 400,
      statusMessage: 'Periodo no válido (AAAA, AAAA-Qn o AAAA-MM)',
    })
  if (!isoDate(b.dueDate))
    throw createError({ statusCode: 400, statusMessage: 'Fecha de vencimiento no válida' })
  const socios = all(
    `SELECT sm.id, sm.fee_plan_id, fp.name, fp.amount_cents,
      (SELECT 1 FROM sepa_mandates mm WHERE mm.society_member_id = sm.id AND mm.status = 'active') AS has_mandate
    FROM society_members sm JOIN fee_plans fp ON fp.id = sm.fee_plan_id
    WHERE sm.group_id = ? AND sm.status = 'active' AND fp.interval = ? AND fp.active = 1`,
    m.group_id,
    interval,
  )
  let created = 0
  for (const s of socios) {
    const r = run(
      `INSERT OR IGNORE INTO society_payments (id, group_id, society_member_id, fee_plan_id, period, concept, amount_cents, method, due_date) VALUES (?,?,?,?,?,?,?,?,?)`,
      uid(),
      m.group_id,
      s.id,
      s.fee_plan_id,
      b.period,
      `${s.name} ${b.period}`,
      s.amount_cents,
      s.has_mandate ? 'sepa' : 'transfer',
      b.dueDate,
    )
    if (r.changes) created++
  }
  if (created)
    audit(event, {
      groupId: m.group_id,
      area: 'payments',
      action: 'society.fees.generate',
      entity: 'society_payment',
      summary: `Cuotas del periodo ${b.period} generadas: ${created}`,
    })
  return { data: { created, skipped: socios.length - created } }
})
