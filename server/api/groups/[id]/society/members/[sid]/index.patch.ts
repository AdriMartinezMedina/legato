import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  const b = await parseBody(
    event,
    z.object({
      fullName: socioFields.fullName.optional(),
      email: socioFields.email.optional(),
      phone: z.string().trim().max(40).nullable().optional(),
      nif: z.string().trim().max(20).nullable().optional(),
      address: z.string().trim().max(200).nullable().optional(),
      feePlanId: z.string().nullable().optional(),
      status: z.enum(['pending', 'active', 'inactive']).optional(),
      membershipId: z.string().nullable().optional(),
      custom: z.record(z.string(), z.unknown()).optional(),
    }),
  )
  assertPlan(m.group_id, b.feePlanId)
  assertUnique(m.group_id, b.email, b.nif || undefined, s.id)

  let userId = s.user_id as string | null
  let membershipId = s.membership_id as string | null
  if (b.membershipId !== undefined) {
    if (b.membershipId === null) {
      userId = null
      membershipId = null
    } else {
      const ms = one(
        'SELECT id, user_id FROM memberships WHERE id = ? AND group_id = ? AND left_at IS NULL',
        b.membershipId,
        m.group_id,
      )
      if (!ms) throw createError({ statusCode: 404, statusMessage: 'Músico no encontrado' })
      if (!ms.user_id)
        throw createError({ statusCode: 400, statusMessage: 'Ese músico aún no tiene cuenta' })
      if (
        one(
          'SELECT 1 FROM society_members WHERE group_id = ? AND user_id = ? AND id != ?',
          m.group_id,
          ms.user_id,
          s.id,
        )
      ) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Ese usuario ya está vinculado a otro socio',
        })
      }
      userId = ms.user_id
      membershipId = ms.id
    }
  }

  let custom = JSON.parse(s.custom || '{}')
  if (b.custom) custom = cleanCustom(m.group_id, { ...custom, ...b.custom })

  let joined = s.joined_at,
    left = s.left_at
  if (b.status && b.status !== s.status) {
    if (b.status === 'active') {
      joined = s.joined_at ?? today()
      left = null
    }
    if (b.status === 'inactive') left = today()
    logSociety(m.group_id, s.id, 'estado', `${s.status} → ${b.status}`)
  }
  if (b.feePlanId !== undefined && b.feePlanId !== s.fee_plan_id)
    logSociety(m.group_id, s.id, 'plan', b.feePlanId ?? 'sin plan')
  if (b.membershipId !== undefined && membershipId !== s.membership_id)
    logSociety(m.group_id, s.id, 'vinculo', membershipId ? 'Vinculado a músico' : 'Desvinculado')

  run(
    `UPDATE society_members SET full_name = ?, email = ?, email_opt_out = ?, phone = ?, nif = ?, address = ?, fee_plan_id = ?, status = ?, membership_id = ?, user_id = ?, custom = ?, joined_at = ?, left_at = ? WHERE id = ?`,
    b.fullName ?? s.full_name,
    b.email ?? s.email,
    // Un email nuevo no hereda la baja del anterior
    b.email !== undefined && b.email !== s.email ? 0 : s.email_opt_out,
    b.phone === undefined ? s.phone : b.phone || null,
    b.nif === undefined ? s.nif : b.nif || null,
    b.address === undefined ? s.address : b.address || null,
    b.feePlanId === undefined ? s.fee_plan_id : b.feePlanId,
    b.status ?? s.status,
    membershipId,
    userId,
    JSON.stringify(custom),
    joined,
    left,
    s.id,
  )
  const updated = loadSocio(m.group_id, s.id)
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.member.update',
    entity: 'society_member',
    entityId: s.id,
    summary: `Socio editado: ${updated.full_name}`,
    before: pick(s, [
      'full_name',
      'email',
      'phone',
      'nif',
      'address',
      'status',
      'fee_plan_id',
      'membership_id',
      'custom',
    ]),
    after: pick(updated, [
      'full_name',
      'email',
      'phone',
      'nif',
      'address',
      'status',
      'fee_plan_id',
      'membership_id',
      'custom',
    ]),
  })
  return { data: serializeSocio(updated) }
})
