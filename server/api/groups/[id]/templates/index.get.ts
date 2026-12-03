export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Events')
  const rows = all(
    'SELECT id, name FROM musician_templates WHERE group_id = ? ORDER BY name',
    m.group_id,
  )
  return {
    data: rows.map((r) => ({
      ...r,
      memberIds: all('SELECT membership_id FROM template_members WHERE template_id = ?', r.id).map(
        (x) => x.membership_id,
      ),
    })),
  }
})
