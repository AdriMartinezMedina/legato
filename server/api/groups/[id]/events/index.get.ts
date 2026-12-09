export default defineEventHandler((event): Api<EventListItem[]> => {
  const m = requireMember(event)
  const { from, to, type } = getQuery(event) as Record<string, string | undefined>
  const where = ['e.group_id = ?']
  const params: any[] = [m.id, m.group_id]
  if (from) {
    where.push('e.starts_at >= ?')
    params.push(from)
  }
  if (to) {
    where.push('e.starts_at <= ?')
    params.push(to)
  }
  if (type) {
    where.push('e.type = ?')
    params.push(type)
  }
  const rows = all(
    `
    SELECT e.id, e.type, e.title, e.description, e.starts_at AS startsAt, e.ends_at AS endsAt, e.timezone,
           e.locality, e.online, e.series_id AS seriesId, e.cancelled_at AS cancelledAt,
           me.forecast AS myForecast, me.membership_id IS NOT NULL AS invited,
           (SELECT COUNT(*) FROM event_questions q WHERE q.event_id = e.id) AS questionCount,
           (SELECT COUNT(*) FROM event_players p WHERE p.event_id = e.id AND p.forecast = 'confirmed') AS confirmed,
           (SELECT COUNT(*) FROM event_players p WHERE p.event_id = e.id AND p.forecast = 'declined') AS declined,
           (SELECT COUNT(*) FROM event_players p WHERE p.event_id = e.id AND p.forecast IS NULL) AS pending
    FROM events e LEFT JOIN event_players me ON me.event_id = e.id AND me.membership_id = ?
    WHERE ${where.join(' AND ')} ORDER BY e.starts_at LIMIT 500`,
    ...params,
  )
  return { data: rows.map((r) => ({ ...r, online: !!r.online, invited: !!r.invited })) }
})
