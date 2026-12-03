import { z } from 'zod'

// Alta pública: crea un socio pendiente de aprobación. Responde igual si el email ya existe (sin enumeración).
export default defineEventHandler(async (event) => {
  if (
    !allow(`society-join:${clientIp(event)}`, Number(process.env.LEGATO_JOIN_LIMIT || 10), 3600_000)
  ) {
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiadas solicitudes, inténtalo más tarde',
    })
  }
  const g = one(
    'SELECT g.id, g.display_name, s.public_signup FROM groups g LEFT JOIN society_settings s ON s.group_id = g.id WHERE g.username = ?',
    getRouterParam(event, 'username')!,
  )
  if (!g?.public_signup)
    throw createError({ statusCode: 404, statusMessage: 'Sociedad no encontrada' })
  const b = await parseBody(
    event,
    z.object({
      ...socioFields,
      planId: z.string().optional(),
      iban: z.string().trim().optional(),
      accept: z.literal(true, { message: 'Debes aceptar las condiciones' }),
    }),
  )
  if (
    b.planId &&
    !one('SELECT 1 FROM fee_plans WHERE id = ? AND group_id = ? AND active = 1', b.planId, g.id)
  )
    throw createError({ statusCode: 400, statusMessage: 'Plan de cuota desconocido' })
  if (b.iban && !isValidIban(b.iban))
    throw createError({ statusCode: 400, statusMessage: 'IBAN no válido' })
  const dup = one(
    'SELECT 1 FROM society_members WHERE group_id = ? AND (lower(email) = ? OR (? IS NOT NULL AND upper(nif) = upper(?)))',
    g.id,
    b.email,
    b.nif ?? null,
    b.nif ?? null,
  )
  if (!dup) {
    const id = uid()
    run(
      `INSERT INTO society_members (id, group_id, full_name, email, phone, nif, address, status, fee_plan_id) VALUES (?,?,?,?,?,?,?, 'pending', ?)`,
      id,
      g.id,
      b.fullName,
      b.email,
      b.phone ?? null,
      b.nif ?? null,
      b.address ?? null,
      b.planId ?? null,
    )
    logSociety(g.id, id, 'alta', 'Solicitud pública')
    if (b.iban) createMandate(g.id, id, b.iban, b.fullName, today())
    const admins = all(
      `SELECT user_id, permissions FROM memberships WHERE group_id = ? AND role = 'admin' AND left_at IS NULL AND user_id IS NOT NULL`,
      g.id,
    )
      .filter((a) => {
        const p = JSON.parse(a.permissions) as string[]
        return !p.length || p.includes('Owner') || p.includes('Society')
      })
      .map((a) => a.user_id as string)
    notifyUsers(admins, {
      groupId: g.id,
      type: 'society',
      title: 'Nueva solicitud de socio',
      body: `${b.fullName} ha solicitado hacerse socio de ${g.display_name}.`,
      link: `/groups/${g.id}/society`,
    })
  }
  setResponseStatus(event, 201)
  return { data: { ok: true } }
})
