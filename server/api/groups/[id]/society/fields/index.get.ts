export default defineEventHandler((event): Api<MemberField[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      'SELECT id, label, type, options, position FROM member_fields WHERE group_id = ? ORDER BY position, label',
      m.group_id,
    ).map((f) => ({ ...f, options: f.options ? JSON.parse(f.options) : null })),
  }
})
