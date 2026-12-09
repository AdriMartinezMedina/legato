export default defineEventHandler((event): Api<AppNotification[], { unread: number }> => {
  const u = requireUser(event)
  const q = getQuery(event)
  const unreadOnly = q.unread === 'true'
  const rows = all(
    `SELECT id, group_id AS groupId, type, title, body, link, created_at AS createdAt, read_at AS readAt
                    FROM notifications WHERE user_id = ? ${unreadOnly ? 'AND read_at IS NULL' : ''}
                    ORDER BY created_at DESC, rowid DESC LIMIT 100`,
    u.id,
  )
  const unread = one(
    'SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL',
    u.id,
  )!.n
  return { data: rows, unread }
})
