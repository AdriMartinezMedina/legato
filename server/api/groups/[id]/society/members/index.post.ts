import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      ...socioFields,
      feePlanId: z.string().optional(),
      status: z.enum(['pending', 'active']).default('active'),
      custom: z.record(z.string(), z.unknown()).optional(),
      iban: z.string().trim().optional(),
      mandateSignedAt: z.string().optional(),
    }),
  )
  assertPlan(m.group_id, b.feePlanId)
  assertUnique(m.group_id, b.email, b.nif)
  if (b.iban && !isValidIban(b.iban))
    throw createError({ statusCode: 400, statusMessage: 'IBAN no válido' })
  if (b.mandateSignedAt && !isoDate(b.mandateSignedAt))
    throw createError({ statusCode: 400, statusMessage: 'Fecha de mandato no válida' })
  const custom = cleanCustom(m.group_id, b.custom)
  const id = uid()
  run(
    `INSERT INTO society_members (id, group_id, full_name, email, phone, nif, address, status, fee_plan_id, custom, joined_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`,
    id,
    m.group_id,
    b.fullName,
    b.email,
    b.phone ?? null,
    b.nif ?? null,
    b.address ?? null,
    b.status,
    b.feePlanId ?? null,
    JSON.stringify(custom),
    b.status === 'active' ? today() : null,
  )
  logSociety(
    m.group_id,
    id,
    'alta',
    b.status === 'active' ? 'Alta directa' : 'Pendiente de aprobación',
  )
  if (b.iban) createMandate(m.group_id, id, b.iban, b.fullName, b.mandateSignedAt ?? today())
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.member.create',
    entity: 'society_member',
    entityId: id,
    summary: `Alta de socio: ${b.fullName}${b.iban ? ' (con mandato SEPA)' : ''}`,
    after: { full_name: b.fullName, email: b.email, status: b.status, fee_plan_id: b.feePlanId },
  })
  setResponseStatus(event, 201)
  return { data: serializeSocio(loadSocio(m.group_id, id)) }
})
