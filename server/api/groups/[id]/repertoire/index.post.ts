export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Repertoire')
  const b = await parseBody(event, pieceSchema)
  const id = uid()
  run(
    'INSERT INTO repertoire (id, group_id, title, composer, tags, created_by) VALUES (?,?,?,?,?,?)',
    id,
    m.group_id,
    b.title,
    b.composer ?? null,
    JSON.stringify(b.tags),
    m.id,
  )
  return { data: { id } }
})
