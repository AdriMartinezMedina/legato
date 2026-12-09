export default defineEventHandler((event): Api<SocioDetail> => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  const history = all(
    'SELECT action, detail, created_at AS createdAt FROM society_history WHERE society_member_id = ? ORDER BY created_at DESC, rowid DESC',
    s.id,
  )
  const payments = all(
    'SELECT id, period, concept, amount_cents AS amountCents, method, status, due_date AS dueDate, paid_at AS paidAt FROM society_payments WHERE society_member_id = ? ORDER BY due_date DESC',
    s.id,
  )
  return { data: { ...serializeSocio(s), history, payments } }
})
