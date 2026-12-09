// Regla de cobro: genera un pago pendiente por cada músico que asistió al evento (idempotente por evento+músico).
export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Payments')
  const eventId = getRouterParam(event, 'eventId')!
  const b = await parseBody(event, paymentGenerateSchema)
  const ev = one('SELECT title FROM events WHERE id = ? AND group_id = ?', eventId, m.group_id)
  if (!ev) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  const attendees = all(
    `SELECT membership_id AS id FROM event_players WHERE event_id = ? AND attended = 1`,
    eventId,
  )
  let created = 0
  for (const a of attendees) {
    if (
      one(
        `SELECT 1 FROM payments WHERE event_id = ? AND membership_id = ? AND status != 'cancelled'`,
        eventId,
        a.id,
      )
    )
      continue
    run(
      `INSERT INTO payments (id, group_id, type, concept, amount, currency, membership_id, event_id)
         VALUES (?,?, 'expense', ?,?,?,?,?)`,
      uid(),
      m.group_id,
      b.concept ?? `Cobro: ${ev.title}`,
      Math.round(b.amount * 100) / 100,
      b.currency,
      a.id,
      eventId,
    )
    created++
  }
  if (created)
    audit(event, {
      groupId: m.group_id,
      area: 'payments',
      action: 'payment.generate',
      entity: 'event',
      entityId: eventId,
      summary: `${created} cobros generados para «${ev.title}» (${fmtMoney(b.amount, b.currency)} c/u)`,
    })
  return { data: { created } }
})
