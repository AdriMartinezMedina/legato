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
    `SELECT id, email FROM society_members WHERE group_id = ? AND email IS NOT NULL AND email_opt_out = 0 ${b.status === 'all' ? '' : 'AND status = ?'}`,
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
    enqueueEmail({
      to: s.email,
      subject: b.subject,
      text: b.body,
      kind: 'society',
      senderName: group?.name,
      unsubscribe: `society:${s.id}`,
    })
  }
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.mailing',
    entity: 'society_mailing',
    entityId: id,
    summary: `Envío a socios: «${b.subject}» (${socios.length} destinatarios)`,
  })
  setResponseStatus(event, 201)
  return { data: { id, recipients: socios.length } }
})
