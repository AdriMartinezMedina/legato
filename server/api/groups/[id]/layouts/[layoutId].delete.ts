export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const r = run(
    'DELETE FROM stage_layouts WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'layoutId')!,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Plano no encontrado' })
  setResponseStatus(event, 204)
  return null
})
