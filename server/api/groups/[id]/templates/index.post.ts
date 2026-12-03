export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const b = await parseBody(event, templateSchema)
  const valid = new Set(
    all('SELECT id FROM memberships WHERE group_id = ? AND left_at IS NULL', m.group_id).map(
      (r) => r.id,
    ),
  )
  const ids = b.memberIds.filter((id) => valid.has(id))
  if (!ids.length) throw createError({ statusCode: 400, statusMessage: 'Ningún miembro válido' })
  const id = uid()
  run('INSERT INTO musician_templates (id, group_id, name) VALUES (?,?,?)', id, m.group_id, b.name)
  for (const mid of ids)
    run('INSERT INTO template_members (template_id, membership_id) VALUES (?,?)', id, mid)
  setResponseStatus(event, 201)
  return { data: { id } }
})
