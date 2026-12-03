export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  run('DELETE FROM society_members WHERE id = ?', s.id)
  setResponseStatus(event, 204)
  return null
})
