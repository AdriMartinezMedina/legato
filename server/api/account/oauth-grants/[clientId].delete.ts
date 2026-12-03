export default defineEventHandler((event) => {
  const u = requireUser(event)
  const clientId = getRouterParam(event, 'clientId')!
  const r = run(
    `UPDATE oauth_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL`,
    u.id,
    clientId,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Concesión no encontrada' })
  return { data: { revoked: Number(r.changes) } }
})
