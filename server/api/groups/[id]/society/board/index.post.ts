import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      memberId: z.string().optional(),
      name: z.string().trim().min(2).max(120).optional(),
      role: z.string().trim().min(2).max(60),
      since: z.string().optional(),
    }),
  )
  let name = b.name
  if (b.memberId) name = loadSocio(m.group_id, b.memberId).full_name
  if (!name) throw createError({ statusCode: 400, statusMessage: 'Indica un socio o un nombre' })
  if (b.since && !isoDate(b.since))
    throw createError({ statusCode: 400, statusMessage: 'Fecha no válida' })
  const id = uid()
  run(
    'INSERT INTO board_members (id, group_id, society_member_id, name, role, since) VALUES (?,?,?,?,?,?)',
    id,
    m.group_id,
    b.memberId ?? null,
    name,
    b.role,
    b.since ?? null,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.board.create',
    entity: 'board_member',
    entityId: id,
    summary: `Cargo de junta: ${name} (${b.role})`,
  })
  setResponseStatus(event, 201)
  return { data: { id } }
})
