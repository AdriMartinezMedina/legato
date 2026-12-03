const DAY = 864e5

export default defineV1((event) => {
  const m = requireMember(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const limit = pageLimit(q)
  const where = ['e.group_id = ?']
  const params: any[] = [m.id, m.group_id]

  if (q.startDate && q.endDate) {
    const span = new Date(q.endDate).getTime() - new Date(q.startDate).getTime()
    if (Number.isNaN(span))
      throw createError({ statusCode: 400, statusMessage: 'Fechas no válidas' })
    if (span > 366 * DAY)
      throw createError({ statusCode: 400, statusMessage: 'El rango máximo es de 366 días' })
  }
  if (q.startDate) {
    where.push('e.starts_at >= ?')
    params.push(q.startDate.slice(0, 19))
  }
  if (q.endDate) {
    where.push('e.starts_at <= ?')
    params.push(q.endDate.slice(0, 19))
  }
  if (q.type) {
    where.push('e.type = ?')
    params.push(q.type)
  }
  if (q.updatedSince) {
    where.push('e.updated_at >= ?')
    params.push(q.updatedSince.replace('T', ' ').slice(0, 19))
  } else where.push('e.cancelled_at IS NULL') // con updatedSince se incluyen cancelados para sincronizar

  const cur = decodeCursor(q.cursor)
  if (cur) {
    where.push('(e.starts_at > ? OR (e.starts_at = ? AND e.id > ?))')
    params.push(cur[0], cur[0], cur[1])
  }

  const rows = all(
    `
    SELECT e.id, e.type, e.title, e.description, e.starts_at AS startsAt, e.ends_at AS endsAt, e.timezone, e.locality,
           e.online, e.updated_at AS updatedAt, e.cancelled_at AS cancelledAt, me.forecast AS myForecast
    FROM events e LEFT JOIN event_players me ON me.event_id = e.id AND me.membership_id = ?
    WHERE ${where.join(' AND ')} ORDER BY e.starts_at, e.id LIMIT ?`,
    ...params,
    limit + 1,
  )

  const hasMore = rows.length > limit
  const page = rows.slice(0, limit)
  const last = page[page.length - 1]
  return {
    data: page.map((r) => ({ ...r, online: !!r.online })),
    pagination: { hasMore, nextCursor: hasMore ? encodeCursor(last.startsAt, last.id) : null },
  }
})
