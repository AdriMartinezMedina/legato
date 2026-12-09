// Los administradores ven todas las particellas; el resto, la general y la de su instrumento principal.
export default defineEventHandler((event): Api<ScoreFile[]> => {
  const m = requireMember(event)
  const pieceId = getRouterParam(event, 'pieceId')!
  if (!one('SELECT 1 FROM repertoire WHERE id = ? AND group_id = ?', pieceId, m.group_id)) {
    throw createError({ statusCode: 404, statusMessage: 'Obra no encontrada' })
  }
  const mine = one('SELECT main_instrument_id AS i FROM memberships WHERE id = ?', m.id)?.i ?? null
  const rows = all(
    `SELECT id, instrument_id AS instrumentId, filename, size, created_at AS createdAt,
                           classification_source AS classificationSource, classification_confidence AS classificationConfidence
                    FROM score_files
                    WHERE piece_id = ? AND group_id = ? ORDER BY instrument_id, filename`,
    pieceId,
    m.group_id,
  )
  return {
    data:
      m.role === 'admin'
        ? rows
        : rows.filter((r) => r.instrumentId === null || r.instrumentId === mine),
  }
})
