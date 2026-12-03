export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const d = one(
    'SELECT id FROM society_documents WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'did')!,
    m.group_id,
  )
  if (!d) throw createError({ statusCode: 404, statusMessage: 'Documento no encontrado' })
  run('DELETE FROM society_documents WHERE id = ?', d.id)
  setResponseStatus(event, 204)
  return null
})
