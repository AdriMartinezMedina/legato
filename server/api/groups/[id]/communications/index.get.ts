export default defineEventHandler((event): Api<Communication[]> => {
  const m = requireMember(event)
  const isAdmin = m.role === 'admin'
  const rows = all(
    `SELECT id, format, title, body, options, anonymous, closes_at AS closesAt, created_at AS createdAt
                    FROM communications WHERE group_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 100`,
    m.group_id,
  )
  const data = rows.map((c) => {
    const options: string[] = JSON.parse(c.options)
    const base = { ...c, options, anonymous: !!c.anonymous }
    if (c.format !== 'survey') return base
    const counts = options.map(
      (_, i) =>
        one(
          'SELECT COUNT(*) AS n FROM communication_votes WHERE communication_id = ? AND option_idx = ?',
          c.id,
          i,
        )!.n,
    )
    const mine = one(
      'SELECT option_idx AS idx FROM communication_votes WHERE communication_id = ? AND membership_id = ?',
      c.id,
      m.id,
    )
    const closed = !!c.closesAt && c.closesAt < new Date().toISOString().slice(0, 19)
    return {
      ...base,
      closed,
      myVote: mine?.idx ?? null,
      counts,
      voters:
        isAdmin && !c.anonymous
          ? all(
              `SELECT mb.display_name AS name, v.option_idx AS idx FROM communication_votes v
               JOIN memberships mb ON mb.id = v.membership_id WHERE v.communication_id = ?`,
              c.id,
            )
          : undefined,
    }
  })
  return { data }
})
