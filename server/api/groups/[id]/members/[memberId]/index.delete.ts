const ownerCount = (groupId: string) =>
  one(
    `SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND left_at IS NULL AND role = 'admin'
  AND user_id IS NOT NULL AND (permissions = '[]' OR permissions LIKE '%"Owner"%')`,
    groupId,
  )!.n as number

// Un miembro puede salirse él mismo; quitar a otro exige permiso Members (y Owner si el otro es propietario).
export default defineEventHandler((event) => {
  const me = requireMember(event)
  const memberId = getRouterParam(event, 'memberId')!
  const target = one(
    'SELECT * FROM memberships WHERE id = ? AND group_id = ? AND left_at IS NULL',
    memberId,
    me.group_id,
  )
  if (!target) throw createError({ statusCode: 404, statusMessage: 'Miembro no encontrado' })

  if (target.id !== me.id) {
    requirePermission(event, 'Members')
    const targetIsOwner =
      target.role === 'admin' &&
      (target.permissions === '[]' || target.permissions.includes('"Owner"'))
    if (targetIsOwner) requireOwner(event)
  }
  const isOwner =
    target.role === 'admin' &&
    (target.permissions === '[]' || target.permissions.includes('"Owner"')) &&
    target.user_id
  if (isOwner && ownerCount(me.group_id) <= 1) {
    throw createError({
      statusCode: 409,
      statusMessage: 'El grupo debe conservar al menos un propietario',
    })
  }
  run(`UPDATE memberships SET left_at = datetime('now') WHERE id = ?`, memberId)
  // Las convocatorias futuras dejan de incluirle; el histórico de asistencia se conserva.
  run(
    `DELETE FROM event_players WHERE membership_id = ? AND event_id IN (SELECT id FROM events WHERE starts_at > datetime('now'))`,
    memberId,
  )
  audit(event, {
    groupId: me.group_id,
    area: 'members',
    action: target.id === me.id ? 'member.leave' : 'member.remove',
    entity: 'membership',
    entityId: memberId,
    summary:
      target.id === me.id
        ? `${target.display_name} ha salido del grupo`
        : `Músico retirado del grupo: ${target.display_name}`,
    before: { role: target.role, permissions: JSON.parse(target.permissions) },
  })
  return { data: { ok: true } }
})
