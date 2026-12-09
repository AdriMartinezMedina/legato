export default defineEventHandler((event): Api<Payment[]> => {
  const m = requireMember(event)
  const canAll =
    m.role === 'admin' &&
    (m.permissions.length === 0 || m.permissions.some((p) => p === 'Owner' || p === 'Payments'))
  const { status, type } = getQuery(event) as Record<string, string | undefined>
  const where = ['p.group_id = ?']
  const params: any[] = [m.group_id]
  if (!canAll) {
    where.push('p.membership_id = ?')
    params.push(m.id)
  }
  if (status) {
    where.push('p.status = ?')
    params.push(status)
  }
  if (type) {
    where.push('p.type = ?')
    params.push(type)
  }
  const rows = all(
    `
    SELECT p.id, p.type, p.status, p.concept, p.amount, p.currency, p.method, p.membership_id AS memberId,
           mb.display_name AS memberName, p.event_id AS eventId, p.note, p.paid_at AS paidAt, p.created_at AS createdAt
    FROM payments p LEFT JOIN memberships mb ON mb.id = p.membership_id
    WHERE ${where.join(' AND ')} ORDER BY p.created_at DESC, p.rowid DESC LIMIT 500`,
    ...params,
  )
  return { data: rows }
})
