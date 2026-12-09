export default defineEventHandler((event): Api<Season[]> => {
  const m = requireMember(event)
  return {
    data: all(
      'SELECT id, title, start_at AS startAt, end_at AS endAt FROM seasons WHERE group_id = ? ORDER BY start_at DESC',
      m.group_id,
    ),
  }
})
