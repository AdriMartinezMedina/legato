import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      subject: z.string().trim().min(2).max(140),
      body: z.string().trim().min(2).max(5000),
      status: z.enum(['active', 'pending', 'inactive', 'all']).default('active'),
    }),
  )
  const socios = all(
    `SELECT id, email FROM society_members WHERE group_id = ? AND email IS NOT NULL ${b.status === 'all' ? '' : 'AND status = ?'}`,
    ...(b.status === 'all' ? [m.group_id] : [m.group_id, b.status]),
  )
  const group = one('SELECT display_name AS name FROM groups WHERE id = ?', m.group_id)
  const id = uid()
  run(
    'INSERT INTO society_mailings (id, group_id, subject, body, recipients) VALUES (?,?,?,?,?)',
    id,
    m.group_id,
    b.subject,
    b.body,
    socios.length,
  )
  for (const s of socios) {
    run(
      'INSERT INTO society_mailing_recipients (mailing_id, society_member_id) VALUES (?,?)',
      id,
      s.id,
    )
    run(
      'INSERT INTO email_outbox (id, to_email, subject, body) VALUES (?,?,?,?)',
      uid(),
      s.email,
      `[${group?.name ?? 'Legato'}] ${b.subject}`,
      b.body,
    )
  }
  setResponseStatus(event, 201)
  return { data: { id, recipients: socios.length } }
})
