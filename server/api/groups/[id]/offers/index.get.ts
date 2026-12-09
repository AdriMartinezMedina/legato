export default defineEventHandler((event): Api<GroupOffer[]> => {
  const m = requirePermission(event, 'Offers')
  const rows = all(
    `
    SELECT o.id, o.title, o.description, o.instrument_id AS instrumentId, o.event_id AS eventId, o.status,
           o.deadline_at AS deadlineAt, (SELECT COUNT(*) FROM offer_applications a WHERE a.offer_id = o.id) AS applications
    FROM offers o WHERE o.group_id = ? ORDER BY o.created_at DESC, o.rowid DESC`,
    m.group_id,
  )
  return { data: rows }
})
