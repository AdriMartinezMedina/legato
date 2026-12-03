export default defineV1((event) => {
  const m = requireMember(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const limit = pageLimit(q)
  const where = ['group_id = ?']
  const params: any[] = [m.group_id]
  // con updatedSince se incluyen los miembros que se fueron (sincronización incremental)
  if (!q.updatedSince) where.push('left_at IS NULL')
  const cur = decodeCursor(q.cursor)
  if (cur) {
    where.push('(display_name > ? OR (display_name = ? AND id > ?))')
    params.push(cur[0], cur[0], cur[1])
  }
  const rows = all(
    `SELECT id, display_name AS displayName, role, registered, main_instrument_id AS mainInstrumentId,
                           joined_at AS joinedAt, left_at AS leftAt
                    FROM memberships WHERE ${where.join(' AND ')} ORDER BY display_name, id LIMIT ?`,
    ...params,
    limit + 1,
  )
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    data: page.map((r) => ({ ...r, registered: !!r.registered })),
    pagination: { hasMore, nextCursor: hasMore ? encodeCursor(last.displayName, last.id) : null },
  }
})
