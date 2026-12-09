export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const id = getRouterParam(event, 'sid')!
  const row = one('SELECT title FROM seasons WHERE id = ? AND group_id = ?', id, m.group_id)
  const r = run('DELETE FROM seasons WHERE id = ? AND group_id = ?', id, m.group_id)
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Temporada no encontrada' })
  audit(event, {
    groupId: m.group_id,
    area: 'deletions',
    action: 'season.delete',
    entity: 'season',
    entityId: id,
    summary: `Temporada borrada: ${row?.title ?? id}`,
  })
  setResponseStatus(event, 204)
  return null
})
