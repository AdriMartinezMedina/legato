import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  const b = await parseBody(
    event,
    z.object({
      iban: z.string().trim(),
      holder: z.string().trim().min(2).max(100).optional(),
      signedAt: z.string().optional(),
      reference: z
        .string()
        .trim()
        .regex(/^[A-Za-z0-9-]{3,35}$/)
        .optional(),
    }),
  )
  if (b.signedAt && !isoDate(b.signedAt))
    throw createError({ statusCode: 400, statusMessage: 'Fecha de firma no válida' })
  const r = createMandate(
    m.group_id,
    s.id,
    b.iban,
    b.holder ?? s.full_name,
    b.signedAt ?? today(),
    b.reference,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.mandate.set',
    entity: 'society_member',
    entityId: s.id,
    summary: `Mandato SEPA registrado: ${s.full_name}`,
    after: { iban: b.iban, holder: b.holder ?? s.full_name, signed_at: b.signedAt ?? today() },
  })
  return { data: r }
})
