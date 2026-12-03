export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Repertoire')
  const r = run(
    'DELETE FROM score_files WHERE id = ? AND piece_id = ? AND group_id = ?',
    getRouterParam(event, 'scoreId'),
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Partitura no encontrada' })
  return { data: { ok: true } }
})
