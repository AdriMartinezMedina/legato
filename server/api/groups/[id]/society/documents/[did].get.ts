// Descarga: admin con permiso Society, o junta/socios según la visibilidad del documento.
export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  const groupId = getRouterParam(event, 'id')!
  const d = one(
    'SELECT visibility, filename, data, storage_key FROM society_documents WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'did')!,
    groupId,
  )
  if (!d || !canSeeDoc(documentAccess(groupId, user.id), d.visibility))
    throw createError({ statusCode: 404, statusMessage: 'Documento no encontrado' })
  return sendStoredFile(event, d, { filename: d.filename, contentType: 'application/octet-stream' })
})
