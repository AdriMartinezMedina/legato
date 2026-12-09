import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({
      label: z.string().trim().min(1).max(60),
      type: z.enum(['text', 'number', 'date', 'select']),
      options: z.array(z.string().trim().min(1).max(60)).max(30).optional(),
    }),
  )
  if (b.type === 'select' && !b.options?.length)
    throw createError({ statusCode: 400, statusMessage: 'Un campo de selección necesita opciones' })
  if (one('SELECT COUNT(*) AS n FROM member_fields WHERE group_id = ?', m.group_id)!.n >= 30)
    throw createError({ statusCode: 400, statusMessage: 'Máximo 30 campos personalizados' })
  const id = uid()
  run(
    'INSERT INTO member_fields (id, group_id, label, type, options, position) VALUES (?,?,?,?,?,?)',
    id,
    m.group_id,
    b.label,
    b.type,
    b.type === 'select' ? JSON.stringify(b.options) : null,
    one('SELECT COUNT(*) AS n FROM member_fields WHERE group_id = ?', m.group_id)!.n,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.field.create',
    entity: 'member_field',
    entityId: id,
    summary: `Campo personalizado creado: ${b.label}`,
  })
  setResponseStatus(event, 201)
  return { data: { id } }
})
