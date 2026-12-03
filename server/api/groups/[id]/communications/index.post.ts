export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Communications')
  const b = await parseBody(event, communicationSchema)
  const id = uid()
  run(
    `INSERT INTO communications (id, group_id, format, title, body, options, anonymous, closes_at, created_by)
       VALUES (?,?,?,?,?,?,?,?,?)`,
    id,
    m.group_id,
    b.format,
    b.title,
    b.body ?? null,
    JSON.stringify(b.format === 'survey' ? b.options : []),
    b.anonymous ? 1 : 0,
    b.closesAt ?? null,
    m.id,
  )
  const members = all(
    `SELECT id FROM memberships WHERE group_id = ? AND left_at IS NULL`,
    m.group_id,
  ).map((r) => r.id)
  notifyMemberships(
    members,
    {
      groupId: m.group_id,
      type: b.format === 'survey' ? 'survey' : 'post',
      title: b.title,
      body: b.body,
      link: `/groups/${m.group_id}/communications`,
    },
    requireUser(event).id,
  )
  setResponseStatus(event, 201)
  return { data: { id } }
})
