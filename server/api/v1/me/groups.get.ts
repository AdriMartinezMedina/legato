export default defineV1((event) => {
  const user = requireUser(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const where = ['m.user_id = ?', 'm.left_at IS NULL']
  const params: any[] = [user.id]
  if (q.role) {
    where.push('m.role = ?')
    params.push(q.role)
  }
  if (q.q) {
    where.push('g.display_name LIKE ?')
    params.push(`%${q.q}%`)
  }
  const sort =
    { displayName: 'g.display_name', joinedAt: 'm.joined_at', role: 'm.role' }[q.sort ?? ''] ??
    'g.display_name'
  const dir = q.direction === 'desc' ? 'DESC' : 'ASC'
  return {
    data: all(
      `SELECT g.id, g.display_name AS displayName, g.username, g.music_style AS musicStyle, g.locality, g.country,
                      m.role, m.joined_at AS joinedAt
               FROM memberships m JOIN groups g ON g.id = m.group_id WHERE ${where.join(' AND ')} ORDER BY ${sort} ${dir}`,
      ...params,
    ),
  }
})
