export default defineEventHandler((event): Api<InventoryItem[]> => {
  const m = requireMember(event)
  const rows = all(
    `
    SELECT i.id, i.category, i.name, i.serial, i.status, i.notes, i.assigned_to AS assignedTo, mb.display_name AS assignedName
    FROM inventory_items i LEFT JOIN memberships mb ON mb.id = i.assigned_to
    WHERE i.group_id = ? ORDER BY i.category, i.name`,
    m.group_id,
  )
  const isManager =
    m.role === 'admin' &&
    (m.permissions.length === 0 || m.permissions.some((p) => p === 'Owner' || p === 'Inventory'))
  // Un miembro raso solo ve lo que tiene asignado
  return { data: isManager ? rows : rows.filter((r) => r.assignedTo === m.id) }
})
