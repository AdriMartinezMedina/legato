export default defineEventHandler((event): Api<StageLayout[]> => {
  const m = requireMember(event)
  const rows = all(
    'SELECT id, name, kind, data, created_at AS createdAt FROM stage_layouts WHERE group_id = ? ORDER BY name',
    m.group_id,
  )
  return { data: rows.map((r) => ({ ...r, positions: JSON.parse(r.data), data: undefined })) }
})
