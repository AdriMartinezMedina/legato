import { z } from 'zod'

// Corrige a mano el instrumento de una particella o la reclasifica con IA ({ reclassify: true }).
export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Repertoire')
  const scoreId = getRouterParam(event, 'scoreId')!
  const row = one(
    'SELECT id, filename, data, storage_key FROM score_files WHERE id = ? AND piece_id = ? AND group_id = ?',
    scoreId,
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Partitura no encontrada' })
  const b = await parseBody(
    event,
    z.object({
      instrumentId: z.string().nullable().optional(),
      reclassify: z.boolean().optional(),
    }),
  )
  if (b.reclassify) {
    const c = await classifyScore(row.filename, await loadFile(row))
    const apply = !!c.instrumentId && c.confidence >= MIN_CONFIDENCE
    if (apply)
      run(
        'UPDATE score_files SET instrument_id = ?, classification_source = ?, classification_confidence = ? WHERE id = ?',
        c.instrumentId,
        c.source,
        c.confidence,
        scoreId,
      )
    return {
      data: {
        id: scoreId,
        applied: apply,
        instrumentId: apply ? c.instrumentId : undefined,
        classification: c,
      },
    }
  }
  if (b.instrumentId === undefined)
    throw createError({ statusCode: 400, statusMessage: 'Indica instrumentId o reclassify' })
  if (b.instrumentId && !one('SELECT 1 FROM instruments WHERE id = ?', b.instrumentId)) {
    throw createError({ statusCode: 400, statusMessage: 'Instrumento desconocido' })
  }
  run(
    'UPDATE score_files SET instrument_id = ?, classification_source = NULL, classification_confidence = NULL WHERE id = ?',
    b.instrumentId,
    scoreId,
  )
  return { data: { id: scoreId, instrumentId: b.instrumentId } }
})
