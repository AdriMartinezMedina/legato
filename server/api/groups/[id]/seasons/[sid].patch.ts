export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const sid = getRouterParam(event, 'sid')!
  const cur = one('SELECT * FROM seasons WHERE id = ? AND group_id = ?', sid, m.group_id)
  if (!cur) throw createError({ statusCode: 404, statusMessage: 'Temporada no encontrada' })
  const b = await parseBody(event, seasonSchema.partial())
  const next = {
    title: b.title ?? cur.title,
    startAt: b.startAt ?? cur.start_at,
    endAt: b.endAt ?? cur.end_at,
  }
  if (next.endAt < next.startAt)
    throw createError({ statusCode: 400, statusMessage: 'La fecha final es anterior al inicio' })
  run(
    'UPDATE seasons SET title = ?, start_at = ?, end_at = ? WHERE id = ?',
    next.title,
    next.startAt,
    next.endAt,
    sid,
  )
  return { data: { id: sid, ...next } }
})
