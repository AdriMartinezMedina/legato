export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const row = one(
    'SELECT name, role FROM board_members WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'bmid')!,
    m.group_id,
  )
  const r = run(
    'DELETE FROM board_members WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'bmid')!,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Cargo no encontrado' })
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.board.delete',
    entity: 'board_member',
    entityId: getRouterParam(event, 'bmid'),
    summary: `Cargo de junta retirado: ${row?.name} (${row?.role})`,
  })
  setResponseStatus(event, 204)
  return null
})
