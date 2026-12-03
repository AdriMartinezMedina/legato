export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Inventory')
  const b = await parseBody(event, inventorySchema)
  const id = uid()
  run(
    'INSERT INTO inventory_items (id, group_id, category, name, serial, notes) VALUES (?,?,?,?,?,?)',
    id,
    m.group_id,
    b.category,
    b.name,
    b.serial ?? null,
    b.notes ?? null,
  )
  setResponseStatus(event, 201)
  return { data: { id } }
})
