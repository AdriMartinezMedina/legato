export default defineEventHandler((event): Api<FeePlan[]> => {
  const m = requirePermission(event, 'Society')
  return {
    data: all(
      `SELECT p.id, p.name, p.amount_cents AS amountCents, p.interval, p.active,
      (SELECT COUNT(*) FROM society_members s WHERE s.fee_plan_id = p.id AND s.status = 'active') AS members
    FROM fee_plans p WHERE p.group_id = ? ORDER BY p.created_at`,
      m.group_id,
    ).map((r) => ({ ...r, active: !!r.active })),
  }
})
