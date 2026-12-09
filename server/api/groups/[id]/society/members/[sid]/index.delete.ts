export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const s = loadSocio(m.group_id, getRouterParam(event, 'sid')!)
  run('DELETE FROM society_members WHERE id = ?', s.id)
  audit(event, {
    groupId: m.group_id,
    area: 'deletions',
    action: 'society.member.delete',
    entity: 'society_member',
    entityId: s.id,
    summary: `Socio borrado: ${s.full_name}`,
    before: pick(s, [
      'full_name',
      'email',
      'phone',
      'nif',
      'address',
      'status',
      'fee_plan_id',
      'membership_id',
      'custom',
    ]),
  })
  setResponseStatus(event, 204)
  return null
})
