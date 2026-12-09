export default defineEventHandler((event): Api<OnboardingInfo> => {
  const m = requireMember(event)
  if (m.role !== 'admin')
    throw createError({ statusCode: 403, statusMessage: 'Solo administradores' })
  const g = m.group_id
  const n = (sql: string) => (one(sql, g)?.n ?? 0) as number
  const society = one(
    'SELECT creditor_iban, public_signup FROM society_settings WHERE group_id = ?',
    g,
  )
  const steps = [
    {
      key: 'members',
      done: n('SELECT COUNT(*) n FROM memberships WHERE group_id = ? AND left_at IS NULL') > 1,
    },
    { key: 'event', done: n('SELECT COUNT(*) n FROM events WHERE group_id = ?') > 0 },
    { key: 'repertoire', done: n('SELECT COUNT(*) n FROM repertoire WHERE group_id = ?') > 0 },
    { key: 'scores', done: n('SELECT COUNT(*) n FROM score_files WHERE group_id = ?') > 0 },
    {
      key: 'communication',
      done: n('SELECT COUNT(*) n FROM communications WHERE group_id = ?') > 0,
    },
    {
      key: 'society',
      optional: true,
      done:
        !!(society?.creditor_iban || society?.public_signup) ||
        n('SELECT COUNT(*) n FROM fee_plans WHERE group_id = ?') > 0,
    },
  ]
  const required = steps.filter((s) => !s.optional)
  return {
    data: { steps, completed: required.filter((s) => s.done).length, total: required.length },
  }
})
