export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const eventId = getRouterParam(event, 'eventId')!
  const r = run(
    `UPDATE events SET cancelled_at = datetime('now'), updated_at = datetime('now')
                 WHERE id = ? AND group_id = ? AND cancelled_at IS NULL`,
    eventId,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  const ev = one('SELECT title, starts_at FROM events WHERE id = ?', eventId)!
  const players = all('SELECT membership_id FROM event_players WHERE event_id = ?', eventId).map(
    (p) => p.membership_id,
  )
  notifyMemberships(
    players,
    {
      groupId: m.group_id,
      type: 'event_cancelled',
      title: `Evento cancelado: ${ev.title}`,
      body: ev.starts_at.slice(0, 16).replace('T', ' '),
      link: `/groups/${m.group_id}/events/${eventId}`,
    },
    requireUser(event).id,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'deletions',
    action: 'event.cancel',
    entity: 'event',
    entityId: eventId,
    summary: `Evento cancelado: ${ev.title}`,
  })
  return { data: { ok: true } }
})
