export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const lid = getRouterParam(event, 'layoutId')!
  const cur = one('SELECT id FROM stage_layouts WHERE id = ? AND group_id = ?', lid, m.group_id)
  if (!cur) throw createError({ statusCode: 404, statusMessage: 'Plano no encontrado' })
  const b = await parseBody(event, layoutSchema.partial())
  if (b.name) run('UPDATE stage_layouts SET name = ? WHERE id = ?', b.name, lid)
  if (b.kind) run('UPDATE stage_layouts SET kind = ? WHERE id = ?', b.kind, lid)
  if (b.positions) {
    const valid = new Set(
      all('SELECT id FROM memberships WHERE group_id = ?', m.group_id).map((r) => r.id),
    )
    run(
      'UPDATE stage_layouts SET data = ? WHERE id = ?',
      JSON.stringify(b.positions.filter((p) => valid.has(p.membershipId))),
      lid,
    )
  }
  return { data: { id: lid } }
})
