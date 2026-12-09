export default defineEventHandler((event): Api<AttendanceStats> => {
  const m = requireMember(event)
  const { from, to, type, memberId, seasonId } = getQuery(event) as Record<
    string,
    string | undefined
  >
  const isAdmin = m.role === 'admin'
  const where = ['e.group_id = ?', 'e.cancelled_at IS NULL']
  const params: any[] = [m.group_id]
  if (seasonId) {
    const s = one(
      'SELECT start_at, end_at FROM seasons WHERE id = ? AND group_id = ?',
      seasonId,
      m.group_id,
    )
    if (!s) throw createError({ statusCode: 404, statusMessage: 'Temporada no encontrada' })
    where.push('e.starts_at >= ?', 'e.starts_at <= ?')
    params.push(s.start_at + 'T00:00:00', s.end_at + 'T23:59:59')
  }
  if (from) {
    where.push('e.starts_at >= ?')
    params.push(from)
  }
  if (to) {
    where.push('e.starts_at <= ?')
    params.push(to)
  }
  if (type) {
    where.push('e.type = ?')
    params.push(type)
  }
  // Un miembro raso solo ve sus propias métricas
  const target = isAdmin ? memberId : m.id
  if (target) {
    where.push('p.membership_id = ?')
    params.push(target)
  }

  const rows = all(
    `
    SELECT mb.id, mb.display_name AS displayName, mb.main_instrument_id AS mainInstrumentId,
      COUNT(*) AS invited,
      SUM(p.forecast = 'confirmed') AS confirmed, SUM(p.forecast = 'declined') AS declined,
      SUM(p.forecast IS NULL) AS pending,
      SUM(p.attended = 1) AS attended, SUM(p.attended = 0) AS absent
    FROM event_players p JOIN events e ON e.id = p.event_id JOIN memberships mb ON mb.id = p.membership_id
    WHERE ${where.join(' AND ')} GROUP BY mb.id ORDER BY mb.display_name`,
    ...params,
  )

  const pct = (n: number, d: number) => (d ? Math.round((n / d) * 1000) / 10 : 0)
  const members = rows.map((r) => ({
    ...r,
    attendanceRate: pct(r.attended, r.attended + r.absent),
    forecastRate: pct(r.confirmed, r.invited),
  }))
  const sum = (k: string) => members.reduce((a, r) => a + (r[k] || 0), 0)
  const declineReasons = all(
    `
    SELECT p.decline_reason AS reason, COUNT(*) AS count FROM event_players p JOIN events e ON e.id = p.event_id
    WHERE ${where.join(' AND ')} AND p.decline_reason IS NOT NULL GROUP BY p.decline_reason ORDER BY count DESC`,
    ...params,
  )

  return {
    data: {
      overall: {
        invited: sum('invited'),
        confirmed: sum('confirmed'),
        declined: sum('declined'),
        pending: sum('pending'),
        attended: sum('attended'),
        absent: sum('absent'),
        attendanceRate: pct(sum('attended'), sum('attended') + sum('absent')),
      },
      declineReasons: isAdmin ? declineReasons : [],
      members,
    },
  }
})
