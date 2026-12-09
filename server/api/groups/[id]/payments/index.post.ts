export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Payments')
  const b = await parseBody(event, paymentSchema)
  if (
    b.membershipId &&
    !one('SELECT 1 FROM memberships WHERE id = ? AND group_id = ?', b.membershipId, m.group_id)
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Miembro no válido' })
  }
  if (
    b.eventId &&
    !one('SELECT 1 FROM events WHERE id = ? AND group_id = ?', b.eventId, m.group_id)
  ) {
    throw createError({ statusCode: 400, statusMessage: 'Evento no válido' })
  }
  const id = uid()
  run(
    `INSERT INTO payments (id, group_id, type, concept, amount, currency, method, membership_id, event_id, note)
       VALUES (?,?,?,?,?,?,?,?,?,?)`,
    id,
    m.group_id,
    b.type,
    b.concept,
    Math.round(b.amount * 100) / 100,
    b.currency,
    b.method ?? null,
    b.membershipId ?? null,
    b.eventId ?? null,
    b.note ?? null,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'payment.create',
    entity: 'payment',
    entityId: id,
    summary: `Movimiento creado: ${b.concept} (${fmtMoney(b.amount, b.currency)})`,
    after: { type: b.type, concept: b.concept, amount: b.amount, currency: b.currency },
  })
  setResponseStatus(event, 201)
  return { data: { id } }
})
