import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const b = await parseBody(event, z.object({ endpoint: z.string().max(4096) }))
  const r = run(
    'DELETE FROM push_subscriptions WHERE user_id = ? AND endpoint = ?',
    u.id,
    b.endpoint,
  )
  return { data: { removed: Number(r.changes) } }
})
