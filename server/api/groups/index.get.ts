export default defineEventHandler((event): Api<GroupListItem[]> => {
  const user = requireUser(event)
  const rows = all(
    `
    SELECT g.id, g.display_name AS displayName, g.username, g.music_style AS musicStyle, g.locality,
           m.role, m.joined_at AS joinedAt,
           (SELECT COUNT(*) FROM memberships x WHERE x.group_id = g.id AND x.left_at IS NULL) AS memberCount
    FROM memberships m JOIN groups g ON g.id = m.group_id
    WHERE m.user_id = ? AND m.left_at IS NULL ORDER BY g.display_name`,
    user.id,
  )
  return { data: rows }
})
