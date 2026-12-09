export default defineEventHandler(async (event) => {
  const m = requireMember(event)
  const row = one(
    'SELECT instrument_id, filename, data, storage_key FROM score_files WHERE id = ? AND piece_id = ? AND group_id = ?',
    getRouterParam(event, 'scoreId'),
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  const mine = one('SELECT main_instrument_id AS i FROM memberships WHERE id = ?', m.id)?.i ?? null
  if (!row || (m.role !== 'admin' && row.instrument_id !== null && row.instrument_id !== mine)) {
    throw createError({ statusCode: 404, statusMessage: 'Partitura no encontrada' })
  }
  return sendStoredFile(event, row, { filename: row.filename, contentType: 'application/pdf' })
})
