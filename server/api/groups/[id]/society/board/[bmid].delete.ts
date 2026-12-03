export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const r = run(
    'DELETE FROM board_members WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'bmid')!,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Cargo no encontrado' })
  setResponseStatus(event, 204)
  return null
})
