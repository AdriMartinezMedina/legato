export default defineEventHandler(async (event) => {
  const m = requireMember(event)
  const eventId = getRouterParam(event, 'eventId')!
  const b = await parseBody(event, rsvpSchema)
  const ev = one(
    'SELECT cancelled_at FROM events WHERE id = ? AND group_id = ?',
    eventId,
    m.group_id,
  )
  if (!ev) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  if (ev.cancelled_at)
    throw createError({ statusCode: 409, statusMessage: 'El evento está cancelado' })
  if (b.forecast === 'declined' && !b.declineReason) {
    throw createError({ statusCode: 400, statusMessage: 'Indica el motivo de la ausencia' })
  }
  const block =
    b.forecast === 'confirmed' ? 'confirm' : b.forecast === 'declined' ? 'decline' : null
  const questions = block
    ? all('SELECT * FROM event_questions WHERE event_id = ? AND block = ?', eventId, block)
    : []
  const given = new Map((b.answers ?? []).map((a) => [a.questionId, a]))
  for (const a of given.values()) {
    if (!questions.some((q) => q.id === a.questionId))
      throw createError({
        statusCode: 400,
        statusMessage: 'Pregunta no válida para esta respuesta',
      })
  }
  for (const q of questions) {
    const a = given.get(q.id)
    if (!a) continue
    const options: string[] = JSON.parse(q.options)
    if (options.length && a.answers.some((x) => !options.includes(x)))
      throw createError({ statusCode: 400, statusMessage: `Respuesta no válida: ${q.title}` })
    if (!q.multiselect && a.answers.length > 1)
      throw createError({ statusCode: 400, statusMessage: `Solo una respuesta: ${q.title}` })
    if (a.note && !q.allow_notes)
      throw createError({
        statusCode: 400,
        statusMessage: `Esta pregunta no admite notas: ${q.title}`,
      })
  }
  const r = run(
    `UPDATE event_players SET forecast = ?, decline_reason = ?, decline_note = ?
                 WHERE event_id = ? AND membership_id = ?`,
    b.forecast,
    b.forecast === 'declined' ? b.declineReason! : null,
    b.forecast === 'declined' ? (b.declineNote ?? null) : null,
    eventId,
    m.id,
  )
  if (!r.changes)
    throw createError({ statusCode: 403, statusMessage: 'No estás convocado a este evento' })
  // Las respuestas se reemplazan por completo al cambiar la previsión
  run(
    'DELETE FROM event_answers WHERE membership_id = ? AND question_id IN (SELECT id FROM event_questions WHERE event_id = ?)',
    m.id,
    eventId,
  )
  for (const a of given.values()) {
    run(
      'INSERT INTO event_answers (question_id, membership_id, answers, note) VALUES (?,?,?,?)',
      a.questionId,
      m.id,
      JSON.stringify(a.answers),
      a.note ?? null,
    )
  }
  return { data: { forecast: b.forecast } }
})
