// Registro de auditoría de la agrupación: solo lectura y solo para propietarios. No hay endpoints
// para editarlo ni borrarlo; se purga solo pasado LEGATO_AUDIT_DAYS.
const AREAS = new Set(['payments', 'society', 'members', 'deletions'])
const CSV_MAX = 50_000

const csvCell = (v: unknown) => {
  const s = v == null ? '' : String(v)
  // Evita la inyección de fórmulas al abrir el CSV en una hoja de cálculo
  const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s
  return /[",;\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

export default defineEventHandler((event) => {
  const m = requireOwner(event)
  const q = getQuery(event) as Record<string, string | undefined>
  const where = ['group_id = ?']
  const params: unknown[] = [m.group_id]
  if (q.area) {
    if (!AREAS.has(q.area)) throw createError({ statusCode: 400, statusMessage: 'Área no válida' })
    where.push('area = ?')
    params.push(q.area)
  }
  if (q.actor) {
    where.push('actor_user_id = ?')
    params.push(q.actor)
  }
  for (const [key, op, suffix] of [
    ['from', '>=', 'T00:00:00.000Z'],
    ['to', '<=', 'T23:59:59.999Z'],
  ] as const) {
    const v = q[key]
    if (!v) continue
    if (!isoDate(v)) throw createError({ statusCode: 400, statusMessage: 'Fecha no válida' })
    where.push(`created_at ${op} ?`)
    params.push(v + suffix)
  }

  const cols = `id, area, action, entity, entity_id AS entityId, summary, before, after,
    actor_user_id AS actorId, actor_name AS actorName, actor_email AS actorEmail, via, ip,
    created_at AS createdAt`

  if (q.format === 'csv') {
    const rows = all(
      `SELECT ${cols} FROM audit_log WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`,
      ...params,
      CSV_MAX,
    )
    const head = [
      'fecha',
      'area',
      'accion',
      'resumen',
      'usuario',
      'email',
      'via',
      'ip',
      'antes',
      'despues',
    ]
    const lines = rows.map((r) =>
      [
        r.createdAt,
        r.area,
        r.action,
        r.summary,
        r.actorName,
        r.actorEmail,
        r.via,
        r.ip,
        r.before,
        r.after,
      ]
        .map(csvCell)
        .join(','),
    )
    setHeader(event, 'content-type', 'text/csv; charset=utf-8')
    setHeader(
      event,
      'content-disposition',
      `attachment; filename="auditoria-${new Date().toISOString().slice(0, 10)}.csv"`,
    )
    return '﻿' + [head.join(','), ...lines].join('\r\n') + '\r\n'
  }

  const limit = Math.min(Math.max(Number(q.limit) || 50, 1), 200)
  const cur = decodeCursor(q.cursor)
  if (cur?.length === 2) {
    where.push('(created_at < ? OR (created_at = ? AND id < ?))')
    params.push(cur[0], cur[0], cur[1])
  }
  const rows = all(
    `SELECT ${cols} FROM audit_log WHERE ${where.join(' AND ')} ORDER BY created_at DESC, id DESC LIMIT ?`,
    ...params,
    limit + 1,
  )
  const hasMore = rows.length > limit
  const page = rows.slice(0, limit).map((r) => ({
    ...r,
    before: r.before ? JSON.parse(r.before) : null,
    after: r.after ? JSON.parse(r.after) : null,
  }))
  const actors = all(
    `SELECT actor_user_id AS id, MAX(actor_name) AS name FROM audit_log
     WHERE group_id = ? AND actor_user_id IS NOT NULL GROUP BY actor_user_id ORDER BY name`,
    m.group_id,
  )
  const last = page[page.length - 1]
  return {
    data: page,
    actors,
    nextCursor: hasMore && last ? encodeCursor(last.createdAt, last.id) : null,
  }
})
