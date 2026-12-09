const MAX_BYTES = 10 * 1024 * 1024

// Sube un PDF de partitura (multipart: file, instrumentId opcional; sin instrumento = partitura general).

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Repertoire')

  const pieceId = getRouterParam(event, 'pieceId')!

  if (!one('SELECT 1 FROM repertoire WHERE id = ? AND group_id = ?', pieceId, m.group_id)) {
    throw createError({ statusCode: 404, statusMessage: 'Obra no encontrada' })
  }

  if (Number(getHeader(event, 'content-length') ?? 0) > MAX_BYTES + 4096) {
    throw createError({ statusCode: 413, statusMessage: 'El PDF supera los 10 MB' })
  }

  const parts = await readMultipartFormData(event)

  const file = parts?.find((p) => p.name === 'file' && p.filename)

  if (!file)
    throw createError({ statusCode: 400, statusMessage: 'Falta el archivo (campo "file")' })

  if (file.data.length > MAX_BYTES)
    throw createError({ statusCode: 413, statusMessage: 'El PDF supera los 10 MB' })

  if (file.data.subarray(0, 5).toString('latin1') !== '%PDF-')
    throw createError({ statusCode: 415, statusMessage: 'Solo se admiten archivos PDF' })

  const instrumentId =
    parts
      ?.find((p) => p.name === 'instrumentId')
      ?.data.toString()
      .trim() || null

  if (instrumentId && !one('SELECT 1 FROM instruments WHERE id = ?', instrumentId)) {
    throw createError({ statusCode: 400, statusMessage: 'Instrumento desconocido' })
  }

  const filename = safeFilename(file.filename!) || 'partitura.pdf'

  let instrument = instrumentId

  let classification: Classification | null = null

  const auto =
    parts
      ?.find((p) => p.name === 'autoClassify')
      ?.data.toString()
      .trim() === 'true'

  if (!instrument && auto) {
    classification = await classifyScore(filename, file.data)

    if (classification.instrumentId && classification.confidence >= MIN_CONFIDENCE)
      instrument = classification.instrumentId
  }

  const id = uid()
  const stored = await storeFile(fileKey('scores', m.group_id, id, filename), file.data, {
    filename,
    contentType: 'application/pdf',
  })

  run(
    `INSERT INTO score_files (id, group_id, piece_id, instrument_id, filename, size, data, storage_key, uploaded_by, classification_source, classification_confidence)
       VALUES (?,?,?,?,?,?,?,?,?,?,?)`,

    id,
    m.group_id,
    pieceId,
    instrument,
    filename,
    file.data.length,
    stored.data,
    stored.storageKey,
    m.id,

    classification && instrument ? classification.source : null,
    classification && instrument ? classification.confidence : null,
  )

  setResponseStatus(event, 201)

  return {
    data: { id, instrumentId: instrument, filename, size: file.data.length, classification },
  }
})
