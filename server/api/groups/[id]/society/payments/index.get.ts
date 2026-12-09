export default defineEventHandler((event): Api<SocietyPayment[]> => {
  const m = requirePermission(event, 'Society')
  const q = getQuery(event)
  const where = ['p.group_id = ?']
  const args: any[] = [m.group_id]
  if (typeof q.status === 'string') {
    where.push('p.status = ?')
    args.push(q.status)
  }
  if (typeof q.period === 'string') {
    where.push('p.period = ?')
    args.push(q.period)
  }
  if (typeof q.memberId === 'string') {
    where.push('p.society_member_id = ?')
    args.push(q.memberId)
  }
  return {
    data: all(
      `SELECT p.id, p.society_member_id AS memberId, sm.full_name AS memberName, p.period, p.concept, p.amount_cents AS amountCents,
      p.method, p.status, p.due_date AS dueDate, p.paid_at AS paidAt, p.batch_id AS batchId
    FROM society_payments p JOIN society_members sm ON sm.id = p.society_member_id
    WHERE ${where.join(' AND ')} ORDER BY p.due_date DESC, sm.full_name LIMIT 5000`,
      ...args,
    ),
  }
})
