// Descarga: admin con permiso Society, o junta/socios según la visibilidad del documento.
export default defineEventHandler((event) => {
  const user = requireUser(event)
  const groupId = getRouterParam(event, 'id')!
  const d = one(
    'SELECT * FROM society_documents WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'did')!,
    groupId,
  )
  if (!d || !canSeeDoc(documentAccess(groupId, user.id), d.visibility))
    throw createError({ statusCode: 404, statusMessage: 'Documento no encontrado' })
  setHeaders(event, {
    'content-type': 'application/octet-stream',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(d.filename)}`,
    'x-content-type-options': 'nosniff',
    'cache-control': 'private, no-store',
  })
  return Buffer.from(d.data)
})
