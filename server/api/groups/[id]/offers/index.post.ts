export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Offers')
  const b = await parseBody(event, offerSchema)
  if (
    b.eventId &&
    !one('SELECT 1 FROM events WHERE id = ? AND group_id = ?', b.eventId, m.group_id)
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Evento no válido' })
  }
  const id = uid()
  run(
    'INSERT INTO offers (id, group_id, title, description, instrument_id, event_id, deadline_at) VALUES (?,?,?,?,?,?,?)',
    id,
    m.group_id,
    b.title,
    b.description ?? null,
    b.instrumentId ?? null,
    b.eventId ?? null,
    b.deadlineAt ?? null,
  )
  setResponseStatus(event, 201)
  return { data: { id } }
})
