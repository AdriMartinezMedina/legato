export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const b = await parseBody(event, layoutSchema)
  const valid = new Set(
    all('SELECT id FROM memberships WHERE group_id = ?', m.group_id).map((r) => r.id),
  )
  const positions = b.positions.filter((p) => valid.has(p.membershipId))
  const id = uid()
  run(
    'INSERT INTO stage_layouts (id, group_id, name, kind, data) VALUES (?,?,?,?,?)',
    id,
    m.group_id,
    b.name,
    b.kind,
    JSON.stringify(positions),
  )
  setResponseStatus(event, 201)
  return { data: { id } }
})
