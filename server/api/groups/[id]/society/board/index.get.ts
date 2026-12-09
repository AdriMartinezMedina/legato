export default defineEventHandler((event): Api<BoardMember[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      'SELECT id, society_member_id AS memberId, name, role, since FROM board_members WHERE group_id = ? ORDER BY created_at',
      m.group_id,
    ),
  }
})
