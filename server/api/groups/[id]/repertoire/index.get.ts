export default defineEventHandler((event): Api<Piece[]> => {
  const m = requireMember(event)
  return {
    data: all(
      `SELECT id, title, composer, tags, created_at AS createdAt FROM repertoire WHERE group_id = ? ORDER BY title`,
      m.group_id,
    ).map((r) => ({ ...r, tags: JSON.parse(r.tags) })),
  }
})
