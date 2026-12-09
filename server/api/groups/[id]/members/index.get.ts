export default defineEventHandler((event): Api<GroupMember[]> => {
  const m = requireMember(event)
  const rows = all(
    `
    SELECT id, display_name AS displayName, role, registered, main_instrument_id AS mainInstrumentId,
           joined_at AS joinedAt, left_at AS leftAt, permissions
    FROM memberships WHERE group_id = ? AND left_at IS NULL ORDER BY display_name`,
    m.group_id,
  )
  return {
    data: rows.map(({ permissions, ...r }) => ({
      ...r,
      registered: !!r.registered,
      ...(m.role === 'admin' ? { permissions: JSON.parse(permissions) } : {}),
    })),
  }
})
