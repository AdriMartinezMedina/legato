export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const eventId = getRouterParam(event, 'eventId')!
  const b = await parseBody(event, attendanceSchema)
  if (!one('SELECT 1 FROM events WHERE id = ? AND group_id = ?', eventId, m.group_id)) {
    throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  }
  const r = run(
    `UPDATE event_players SET attended = ?, attended_at = ?, attended_via = ?, remarks = COALESCE(?, remarks)
                 WHERE event_id = ? AND membership_id = ?`,
    b.attended === null ? null : b.attended ? 1 : 0,
    b.attended === null ? null : new Date().toISOString(),
    b.attended === null ? null : 'Admin',
    b.remarks ?? null,
    eventId,
    b.membershipId,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Músico no convocado' })
  return { data: { ok: true } }
})
