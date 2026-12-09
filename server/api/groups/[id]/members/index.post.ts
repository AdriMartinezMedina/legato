export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Members')
  const b = await parseBody(event, placeholderSchema)
  assertCanAddMember(m.group_id)
  const id = uid()
  run(
    `INSERT INTO memberships (id, group_id, display_name, role, main_instrument_id, registered)
       VALUES (?,?,?, 'member', ?, 0)`,
    id,
    m.group_id,
    b.displayName,
    b.mainInstrumentId ?? null,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'members',
    action: 'member.create',
    entity: 'membership',
    entityId: id,
    summary: `Músico añadido: ${b.displayName}`,
    after: { display_name: b.displayName },
  })
  return { data: { id } }
})
