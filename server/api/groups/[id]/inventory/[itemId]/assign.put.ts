export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Inventory')
  const itemId = getRouterParam(event, 'itemId')!
  const b = await parseBody(event, inventoryAssignSchema)
  const item = one(
    'SELECT assigned_to FROM inventory_items WHERE id = ? AND group_id = ?',
    itemId,
    m.group_id,
  )
  if (!item) throw createError({ statusCode: 404, statusMessage: 'Material no encontrado' })
  if (
    b.membershipId &&
    !one('SELECT 1 FROM memberships WHERE id = ? AND group_id = ?', b.membershipId, m.group_id)
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Miembro no válido' })
  }
  if (item.assigned_to) {
    run(
      `UPDATE inventory_history SET returned_at = datetime('now') WHERE item_id = ? AND returned_at IS NULL`,
      itemId,
    )
  }
  if (b.membershipId) {
    run(
      'INSERT INTO inventory_history (item_id, membership_id) VALUES (?,?)',
      itemId,
      b.membershipId,
    )
    run(
      `UPDATE inventory_items SET assigned_to = ?, status = 'assigned' WHERE id = ?`,
      b.membershipId,
      itemId,
    )
  } else {
    run(
      'UPDATE inventory_items SET assigned_to = NULL, status = ? WHERE id = ?',
      b.status ?? 'available',
      itemId,
    )
  }
  return { data: { ok: true } }
})
