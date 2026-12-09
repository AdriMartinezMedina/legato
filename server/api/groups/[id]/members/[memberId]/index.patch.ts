import { z } from 'zod'

const PERMISSIONS = [
  'Owner',
  'Events',
  'Members',
  'Repertoire',
  'Payments',
  'Communications',
  'Inventory',
  'Offers',
  'Society',
] as const
const schema = z.object({
  role: z.enum(['admin', 'member', 'guest']).optional(),
  permissions: z.array(z.enum(PERMISSIONS)).max(PERMISSIONS.length).optional(),
})

const ownerCount = (groupId: string) =>
  one(
    `SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND left_at IS NULL AND role = 'admin'
  AND user_id IS NOT NULL AND (permissions = '[]' OR permissions LIKE '%"Owner"%')`,
    groupId,
  )!.n as number

export default defineEventHandler(async (event) => {
  const me = requireOwner(event)
  const memberId = getRouterParam(event, 'memberId')!
  const b = await parseBody(event, schema)
  const target = one(
    'SELECT * FROM memberships WHERE id = ? AND group_id = ? AND left_at IS NULL',
    memberId,
    me.group_id,
  )
  if (!target) throw createError({ statusCode: 404, statusMessage: 'Miembro no encontrado' })

  const role = b.role ?? target.role
  let permissions: string[] = b.permissions ?? JSON.parse(target.permissions)
  if (role !== 'admin') permissions = []
  else if (!permissions.length || permissions.includes('Owner')) permissions = ['Owner']
  if (role === 'admin' && !target.user_id)
    throw createError({
      statusCode: 400,
      statusMessage: 'Un músico sin cuenta no puede ser administrador',
    })

  run(
    'UPDATE memberships SET role = ?, permissions = ? WHERE id = ?',
    role,
    JSON.stringify(permissions),
    memberId,
  )
  if (ownerCount(me.group_id) < 1) {
    run(
      'UPDATE memberships SET role = ?, permissions = ? WHERE id = ?',
      target.role,
      target.permissions,
      memberId,
    )
    throw createError({
      statusCode: 409,
      statusMessage: 'El grupo debe conservar al menos un propietario',
    })
  }
  audit(event, {
    groupId: me.group_id,
    area: 'members',
    action: 'member.permissions',
    entity: 'membership',
    entityId: memberId,
    summary: `Rol o permisos cambiados: ${target.display_name}`,
    before: { role: target.role, permissions: JSON.parse(target.permissions) },
    after: { role, permissions },
  })
  return { data: { id: memberId, role, permissions } }
})
