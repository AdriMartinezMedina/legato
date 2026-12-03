import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const b = await parseBody(
    event,
    z.object({ notifyEmail: z.boolean().optional(), notifyPush: z.boolean().optional() }),
  )
  if (b.notifyEmail !== undefined)
    run('UPDATE users SET notify_email = ? WHERE id = ?', b.notifyEmail ? 1 : 0, u.id)
  if (b.notifyPush !== undefined)
    run('UPDATE users SET notify_push = ? WHERE id = ?', b.notifyPush ? 1 : 0, u.id)
  const row = one('SELECT notify_email, notify_push FROM users WHERE id = ?', u.id)!
  return { data: { notifyEmail: !!row.notify_email, notifyPush: !!row.notify_push } }
})
