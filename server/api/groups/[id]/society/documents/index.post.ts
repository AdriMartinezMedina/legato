const MAX_BYTES = 10 * 1024 * 1024

const EXT = new Set(['pdf', 'docx', 'xlsx', 'odt', 'txt', 'png', 'jpg', 'jpeg'])

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')

  if (Number(getHeader(event, 'content-length') ?? 0) > MAX_BYTES + 8192)
    throw createError({ statusCode: 413, statusMessage: 'El archivo supera los 10 MB' })

  const parts = await readMultipartFormData(event)

  const file = parts?.find((p) => p.name === 'file' && p.filename)

  if (!file)
    throw createError({ statusCode: 400, statusMessage: 'Falta el archivo (campo "file")' })

  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: 'El archivo supera los 10 MB' })

  const filename = safeFilename(file.filename!)

  const ext = filename.split('.').pop()!.toLowerCase()

  if (!filename.includes('.') || !EXT.has(ext))
    throw createError({ statusCode: 415, statusMessage: 'Tipo de archivo no permitido' })

  const field = (n: string) =>
    parts
      ?.find((p) => p.name === n)
      ?.data.toString()
      .trim()

  const visibility = field('visibility') || 'admins'

  if (!['admins', 'board', 'members'].includes(visibility))
    throw createError({ statusCode: 400, statusMessage: 'Visibilidad no válida' })

  const kind = field('kind') || 'document'

  if (!['document', 'minutes', 'statutes'].includes(kind))
    throw createError({ statusCode: 400, statusMessage: 'Tipo de documento no válido' })

  const title = (field('title') || filename).slice(0, 140)

  const id = uid()
  const stored = await storeFile(fileKey('documents', m.group_id, id, filename), file.data, {
    filename,
    contentType: 'application/octet-stream',
  })

  run(
    'INSERT INTO society_documents (id, group_id, title, kind, visibility, filename, size, data, storage_key) VALUES (?,?,?,?,?,?,?,?,?)',
    id,
    m.group_id,
    title,
    kind,
    visibility,
    filename,
    file.data.length,
    stored.data,
    stored.storageKey,
  )

  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.document.create',
    entity: 'society_document',
    entityId: id,
    summary: `Documento subido: ${title} (${visibility})`,
  })
  setResponseStatus(event, 201)

  return { data: { id, title, kind, visibility, filename, size: file.data.length } }
})
