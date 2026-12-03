export default defineEventHandler((event) => {
  const m = requireMember(event)
  const row = one(
    'SELECT * FROM score_files WHERE id = ? AND piece_id = ? AND group_id = ?',
    getRouterParam(event, 'scoreId'),
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  const mine = one('SELECT main_instrument_id AS i FROM memberships WHERE id = ?', m.id)?.i ?? null
  if (!row || (m.role !== 'admin' && row.instrument_id !== null && row.instrument_id !== mine)) {
    throw createError({ statusCode: 404, statusMessage: 'Partitura no encontrada' })
  }
  setHeaders(event, {
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename*=UTF-8''${encodeURIComponent(row.filename)}`,
    'cache-control': 'private, no-store',
  })
  return Buffer.from(row.data)
})
