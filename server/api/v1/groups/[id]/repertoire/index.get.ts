export default defineV1((event) => {
  const m = requireMember(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const limit = pageLimit(q)
  const where = ['group_id = ?']
  const params: any[] = [m.group_id]
  const cur = decodeCursor(q.cursor)
  if (cur) {
    where.push('(title > ? OR (title = ? AND id > ?))')
    params.push(cur[0], cur[0], cur[1])
  }
  const rows = all(
    `SELECT id, title, composer, tags, created_at AS createdAt FROM repertoire
                    WHERE ${where.join(' AND ')} ORDER BY title, id LIMIT ?`,
    ...params,
    limit + 1,
  )
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    data: page.map((r) => ({ ...r, tags: JSON.parse(r.tags) })),
    pagination: { hasMore, nextCursor: hasMore ? encodeCursor(last.title, last.id) : null },
  }
})
