export default defineEventHandler((event): Api<PublicOffer[]> => {
  requireUser(event)
  const { instrumentId } = getQuery(event) as Record<string, string | undefined>
  const now = new Date().toISOString().slice(0, 19)
  const rows = all(
    `
    SELECT o.id, o.title, o.description, o.instrument_id AS instrumentId, o.deadline_at AS deadlineAt,
           g.display_name AS groupName, g.locality
    FROM offers o JOIN groups g ON g.id = o.group_id
    WHERE o.status = 'open' AND (o.deadline_at IS NULL OR o.deadline_at > ?)
      ${instrumentId ? 'AND o.instrument_id = ?' : ''}
    ORDER BY o.created_at DESC LIMIT 100`,
    ...(instrumentId ? [now, instrumentId] : [now]),
  )
  return { data: rows }
})
