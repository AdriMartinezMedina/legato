export default defineEventHandler(async (event) => {
  const m = requireMember(event)
  const commId = getRouterParam(event, 'commId')!
  const b = await parseBody(event, voteSchema)
  const c = one(
    'SELECT format, options, closes_at FROM communications WHERE id = ? AND group_id = ?',
    commId,
    m.group_id,
  )
  if (!c || c.format !== 'survey')
    throw createError({ statusCode: 404, statusMessage: 'Encuesta no encontrada' })
  if (c.closes_at && c.closes_at < new Date().toISOString().slice(0, 19)) {
    throw createError({ statusCode: 409, statusMessage: 'La encuesta está cerrada' })
  }
  if (b.optionIdx >= JSON.parse(c.options).length)
    throw createError({ statusCode: 400, statusMessage: 'Opción no válida' })
  run(
    `INSERT INTO communication_votes (communication_id, membership_id, option_idx) VALUES (?,?,?)
       ON CONFLICT(communication_id, membership_id) DO UPDATE SET option_idx = excluded.option_idx`,
    commId,
    m.id,
    b.optionIdx,
  )
  return { data: { ok: true } }
})
