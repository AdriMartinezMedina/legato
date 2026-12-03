export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  run(
    `UPDATE sepa_mandates SET status = 'revoked' WHERE society_member_id = ? AND status = 'active'`,
    s.id,
  )
  logSociety(m.group_id, s.id, 'mandato', 'Mandato revocado')
  setResponseStatus(event, 204)
  return null
})
