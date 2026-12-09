import { z } from 'zod'

const channel = z
  .object({
    app: z.boolean().optional(),
    email: z.boolean().optional(),
    push: z.boolean().optional(),
  })
  .strict()

export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const b = await parseBody(
    event,
    z.object({
      notifyEmail: z.boolean().optional(),
      notifyPush: z.boolean().optional(),
      channels: z
        .record(z.string(), channel)
        .refine((r) => Object.keys(r).every(isNotifyCategory), 'Categoría de aviso no válida')
        .optional(),
    }),
  )
  if (b.notifyEmail !== undefined)
    run('UPDATE users SET notify_email = ? WHERE id = ?', b.notifyEmail ? 1 : 0, u.id)
  if (b.notifyPush !== undefined)
    run('UPDATE users SET notify_push = ? WHERE id = ?', b.notifyPush ? 1 : 0, u.id)
  if (b.channels) setNotifyPref(u.id, b.channels)
  const row = one('SELECT notify_email, notify_push, notify_prefs FROM users WHERE id = ?', u.id)!
  return {
    data: {
      notifyEmail: !!row.notify_email,
      notifyPush: !!row.notify_push,
      channels: notifyMatrix(row.notify_prefs),
    },
  }
})
