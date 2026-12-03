export default defineEventHandler((event) => {
  const user = requireUser(event)
  const r = run(
    `UPDATE api_keys SET revoked_at = datetime('now') WHERE id = ? AND user_id = ? AND revoked_at IS NULL`,
    getRouterParam(event, 'keyId'),
    user.id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Clave no encontrada' })
  return { data: { ok: true } }
})
