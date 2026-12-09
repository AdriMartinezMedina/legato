export default defineEventHandler((event): Api<PaymentSummary> => {
  const m = requirePermission(event, 'Payments')
  const rows = all(
    `
    SELECT currency, type, status, ROUND(SUM(amount), 2) AS total, COUNT(*) AS count
    FROM payments WHERE group_id = ? AND status != 'cancelled' GROUP BY currency, type, status`,
    m.group_id,
  )
  const byCurrency: Record<string, any> = {}
  for (const r of rows) {
    const c = (byCurrency[r.currency] ??= {
      income: { paid: 0, pending: 0 },
      expense: { paid: 0, pending: 0 },
    })
    c[r.type][r.status] = r.total
  }
  for (const c of Object.values(byCurrency)) {
    c.balance = Math.round((c.income.paid - c.expense.paid) * 100) / 100
  }
  return { data: byCurrency }
})
