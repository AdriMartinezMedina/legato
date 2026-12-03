const esc = (s: string) =>
  s
    .replace(/\\/g, '\\\\')
    .replace(/\n/g, '\\n')
    .replace(/[,;]/g, (m) => '\\' + m)
const stamp = (naive: string) => naive.replace(/[-:]/g, '').slice(0, 15)

// Feed iCal personal: eventos futuros (y de los últimos 30 días) de todos los grupos del usuario, salvo los que ha rechazado.
export default defineEventHandler((event) => {
  const token = (getRouterParam(event, 'token') ?? '').replace(/\.ics$/, '')
  const user =
    token.length >= 32 ? one('SELECT id FROM users WHERE ical_token = ?', token) : undefined
  if (!user) throw createError({ statusCode: 404, statusMessage: 'Not found' })
  const since = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 19)
  const rows = all(
    `
    SELECT e.id, e.title, e.description, e.starts_at, e.ends_at, e.timezone, e.locality, e.cancelled_at, g.display_name AS grp
    FROM events e JOIN groups g ON g.id = e.group_id
    JOIN memberships m ON m.group_id = e.group_id AND m.user_id = ? AND m.left_at IS NULL
    JOIN event_players p ON p.event_id = e.id AND p.membership_id = m.id
    WHERE e.starts_at >= ? AND COALESCE(p.forecast, '') != 'declined' ORDER BY e.starts_at`,
    user.id,
    since,
  )
  const lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Legato//ES',
    'CALSCALE:GREGORIAN',
    'X-WR-CALNAME:Legato',
  ]
  for (const r of rows) {
    const end =
      r.ends_at ?? new Date(Date.parse(r.starts_at + 'Z') + 2 * 3600e3).toISOString().slice(0, 19)
    lines.push(
      'BEGIN:VEVENT',
      `UID:${r.id}@legato`,
      `DTSTAMP:${new Date().toISOString().replace(/[-:]|\.\d+/g, '')}`,
      `DTSTART;TZID=${r.timezone}:${stamp(r.starts_at)}`,
      `DTEND;TZID=${r.timezone}:${stamp(end)}`,
      `SUMMARY:${esc(`${r.title} (${r.grp})`)}`,
      `STATUS:${r.cancelled_at ? 'CANCELLED' : 'CONFIRMED'}`,
    )
    if (r.description) lines.push(`DESCRIPTION:${esc(r.description)}`)
    if (r.locality) lines.push(`LOCATION:${esc(r.locality)}`)
    lines.push('END:VEVENT')
  }
  lines.push('END:VCALENDAR')
  setHeader(event, 'content-type', 'text/calendar; charset=utf-8')
  return lines.join('\r\n') + '\r\n'
})
