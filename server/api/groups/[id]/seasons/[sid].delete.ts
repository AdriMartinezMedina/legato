export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const r = run(
    'DELETE FROM seasons WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'sid')!,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Temporada no encontrada' })
  setResponseStatus(event, 204)
  return null
})
