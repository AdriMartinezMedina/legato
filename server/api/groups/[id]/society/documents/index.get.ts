export default defineEventHandler((event): Api<SocietyDocument[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      'SELECT id, title, kind, visibility, filename, size, created_at AS createdAt FROM society_documents WHERE group_id = ? ORDER BY created_at DESC',
      m.group_id,
    ),
  }
})
