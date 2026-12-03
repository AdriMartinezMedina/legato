export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const b = await parseBody(event, seasonSchema)
  if (b.endAt < b.startAt)
    throw createError({ statusCode: 400, statusMessage: 'La fecha final es anterior al inicio' })
  const id = uid()
  run(
    'INSERT INTO seasons (id, group_id, title, start_at, end_at) VALUES (?,?,?,?,?)',
    id,
    m.group_id,
    b.title,
    b.startAt,
    b.endAt,
  )
  setResponseStatus(event, 201)
  return { data: { id, ...b } }
})
