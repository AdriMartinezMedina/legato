export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Repertoire')
  const row = one(
    'SELECT s.filename, p.title FROM score_files s JOIN repertoire p ON p.id = s.piece_id WHERE s.id = ? AND s.piece_id = ? AND s.group_id = ?',
    getRouterParam(event, 'scoreId'),
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  const r = run(
    'DELETE FROM score_files WHERE id = ? AND piece_id = ? AND group_id = ?',
    getRouterParam(event, 'scoreId'),
    getRouterParam(event, 'pieceId'),
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Partitura no encontrada' })
  audit(event, {
    groupId: m.group_id,
    area: 'deletions',
    action: 'score.delete',
    entity: 'score_file',
    entityId: getRouterParam(event, 'scoreId'),
    summary: `Partitura borrada: ${row?.filename} (${row?.title})`,
  })
  return { data: { ok: true } }
})
