export default defineEventHandler((event): Api<SepaBatch[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      'SELECT id, msg_id AS msgId, collection_date AS collectionDate, total_cents AS totalCents, count, status, created_at AS createdAt FROM sepa_batches WHERE group_id = ? ORDER BY created_at DESC',
      m.group_id,
    ),
  }
})
