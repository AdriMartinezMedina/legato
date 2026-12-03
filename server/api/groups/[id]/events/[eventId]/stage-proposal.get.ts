// Propuesta determinista (heurística, no IA): secciones en filas de delante hacia atrás, ordenadas dentro de cada fila.
const ROW_BY_SECTION: Record<string, number> = {
  Dirección: 0,
  Voz: 1,
  Cuerda: 1,
  Madera: 2,
  Metal: 3,
  Percusión: 4,
}

export default defineEventHandler((event) => {
  const m = requireMember(event)
  const eventId = getRouterParam(event, 'eventId')!
  if (!one('SELECT 1 FROM events WHERE id = ? AND group_id = ?', eventId, m.group_id)) {
    throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  }
  const players = all(
    `
    SELECT mb.id AS membershipId, mb.display_name AS name, mb.main_instrument_id AS instrumentId,
           COALESCE(i.section, 'Otros') AS section
    FROM event_players p JOIN memberships mb ON mb.id = p.membership_id LEFT JOIN instruments i ON i.id = mb.main_instrument_id
    WHERE p.event_id = ? AND (p.forecast = 'confirmed' OR p.forecast IS NULL) ORDER BY i.section, mb.main_instrument_id, mb.display_name`,
    eventId,
  )

  const kind = getQuery(event).kind === 'parade' ? 'parade' : 'auditorium'
  if (kind === 'parade') {
    // Pasacalle: filas de hasta 4 músicos en marcha, secciones agrupadas de la cabeza a la cola
    const order = [...players].sort(
      (a, b) => (ROW_BY_SECTION[a.section] ?? 5) - (ROW_BY_SECTION[b.section] ?? 5),
    )
    const perRank = 4,
      ranks = Math.max(1, Math.ceil(order.length / perRank))
    const positions = order.map((p, i) => {
      const rank = Math.floor(i / perRank),
        col = i % perRank
      return {
        ...p,
        x: Math.round((((col + 1) * 100) / (perRank + 1)) * 10) / 10,
        y: Math.round((ranks === 1 ? 50 : 8 + (rank * 84) / (ranks - 1)) * 10) / 10,
      }
    })
    return { data: { kind, positions } }
  }
  const rows = new Map<number, typeof players>()
  for (const p of players) {
    const r = ROW_BY_SECTION[p.section] ?? 5
    rows.set(r, [...(rows.get(r) ?? []), p])
  }
  const sortedRows = [...rows.keys()].sort((a, b) => a - b)
  const positions = sortedRows.flatMap((r, rowIdx) => {
    const list = rows.get(r)!
    const y = sortedRows.length === 1 ? 50 : 10 + (rowIdx * 80) / (sortedRows.length - 1)
    return list.map((p, i) => ({
      ...p,
      x: Math.round((((i + 1) * 100) / (list.length + 1)) * 10) / 10,
      y: Math.round(y * 10) / 10,
    }))
  })
  return { data: { kind: 'auditorium', positions } }
})
