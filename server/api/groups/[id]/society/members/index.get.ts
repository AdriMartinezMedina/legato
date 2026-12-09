export default defineEventHandler((event): Api<Socio[]> => {
  const m = requirePermission(event, 'Society')
  const q = getQuery(event)
  const where = ['sm.group_id = ?']
  const args: any[] = [m.group_id]
  if (typeof q.status === 'string' && ['pending', 'active', 'inactive'].includes(q.status)) {
    where.push('sm.status = ?')
    args.push(q.status)
  }
  if (typeof q.q === 'string' && q.q.trim()) {
    where.push(`(sm.full_name LIKE ? OR sm.email LIKE ? OR sm.nif LIKE ?)`)
    const like = `%${q.q.trim().replace(/[%_]/g, '')}%`
    args.push(like, like, like)
  }
  let rows = all(
    `${SOCIO_SELECT} WHERE ${where.join(' AND ')} ORDER BY sm.full_name COLLATE NOCASE LIMIT 2000`,
    ...args,
  ).map(serializeSocio)
  if (q.upToDate === 'true') rows = rows.filter((r) => r.upToDate)
  if (q.upToDate === 'false') rows = rows.filter((r) => !r.upToDate)
  return { data: rows }
})
