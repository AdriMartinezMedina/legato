export default defineEventHandler((event): Api<GroupDetail> => {
  const m = requireMember(event)
  const g = one(
    `SELECT id, display_name AS displayName, username, music_style AS musicStyle, locality, country,
                        invite_code AS inviteCode FROM groups WHERE id = ?`,
    m.group_id,
  )
  if (m.role !== 'admin') delete g.inviteCode
  const seasons = all(
    'SELECT id, title, start_at AS startAt, end_at AS endAt FROM seasons WHERE group_id = ? ORDER BY start_at DESC',
    m.group_id,
  )
  return {
    data: { ...g, seasons, membership: { id: m.id, role: m.role, permissions: m.permissions } },
  }
})
