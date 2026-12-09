export default defineEventHandler((event): Api<SocietyMailing[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      'SELECT id, subject, body, recipients, created_at AS createdAt FROM society_mailings WHERE group_id = ? ORDER BY created_at DESC LIMIT 200',
      m.group_id,
    ),
  }
})
