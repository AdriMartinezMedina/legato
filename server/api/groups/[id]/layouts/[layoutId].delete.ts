export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const id = getRouterParam(event, 'layoutId')!
  const row = one('SELECT name FROM stage_layouts WHERE id = ? AND group_id = ?', id, m.group_id)
  const r = run('DELETE FROM stage_layouts WHERE id = ? AND group_id = ?', id, m.group_id)
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Plano no encontrado' })
  audit(event, {
    groupId: m.group_id,
    area: 'deletions',
    action: 'layout.delete',
    entity: 'layout',
    entityId: id,
    summary: `Plano de escenario borrado: ${row?.name ?? id}`,
  })
  setResponseStatus(event, 204)
  return null
})
