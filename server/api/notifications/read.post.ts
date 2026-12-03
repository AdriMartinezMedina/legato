import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const b = await parseBody(event, z.object({ ids: z.array(z.string()).max(200).optional() }))
  const r = b.ids?.length
    ? run(
        `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL AND id IN (${b.ids.map(() => '?').join(',')})`,
        u.id,
        ...b.ids,
      )
    : run(
        `UPDATE notifications SET read_at = datetime('now') WHERE user_id = ? AND read_at IS NULL`,
        u.id,
      )
  return { data: { updated: Number(r.changes) } }
})
