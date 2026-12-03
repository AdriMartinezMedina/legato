export default defineV1((event) => {
  const m = requireMember(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const limit = pageLimit(q)
  const canAll =
    m.role === 'admin' &&
    (m.permissions.length === 0 || m.permissions.some((p) => p === 'Owner' || p === 'Payments'))
  const where = ['p.group_id = ?']
  const params: any[] = [m.group_id]
  if (!canAll) {
    where.push('p.membership_id = ?')
    params.push(m.id)
  }
  if (q.status) {
    where.push('p.status = ?')
    params.push(q.status)
  }
  const cur = decodeCursor(q.cursor)
  if (cur) {
    where.push('p.rowid < ?')
    params.push(cur[0])
  }
  const rows = all(
    `
    SELECT p.rowid AS rid, p.id, p.type, p.status, p.concept, p.amount, p.currency, p.method, p.membership_id AS memberId,
           p.event_id AS eventId, p.paid_at AS paidAt, p.created_at AS createdAt
    FROM payments p WHERE ${where.join(' AND ')} ORDER BY p.rowid DESC LIMIT ?`,
    ...params,
    limit + 1,
  )
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  return {
    data: page.map(({ rid, ...r }) => r),
    pagination: { hasMore, nextCursor: hasMore ? encodeCursor(page[page.length - 1].rid) : null },
  }
})
