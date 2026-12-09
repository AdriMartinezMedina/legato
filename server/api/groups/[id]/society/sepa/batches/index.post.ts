import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(
    event,
    z.object({ collectionDate: z.string(), paymentIds: z.array(z.string()).max(5000).optional() }),
  )
  if (!isoDate(b.collectionDate) || b.collectionDate <= today())
    throw createError({ statusCode: 400, statusMessage: 'La fecha de cobro debe ser futura' })
  const s = one('SELECT * FROM society_settings WHERE group_id = ?', m.group_id)
  const creditorIban = decryptField(s?.creditor_iban, 'society_settings.creditor_iban')
  if (!s?.creditor_name || !s.creditor_id || !creditorIban || !isValidIban(creditorIban)) {
    throw createError({
      statusCode: 400,
      statusMessage: 'Configura el nombre, IBAN e identificador de acreedor en Ajustes',
    })
  }
  const ids = b.paymentIds ? new Set(b.paymentIds) : null
  const candidates = all(
    `SELECT p.id, p.concept, p.amount_cents, p.society_member_id, sm.full_name,
      md.id AS mandate_id, md.reference, md.iban, md.signed_at, md.sequence
    FROM society_payments p JOIN society_members sm ON sm.id = p.society_member_id
    LEFT JOIN sepa_mandates md ON md.society_member_id = sm.id AND md.status = 'active'
    WHERE p.group_id = ? AND p.status = 'pending' AND p.method = 'sepa' ORDER BY p.due_date, sm.full_name`,
    m.group_id,
  ).filter((r) => !ids || ids.has(r.id))
  const usable = candidates.filter((r) => r.mandate_id)
  const skipped = candidates.length - usable.length
  if (!usable.length)
    throw createError({
      statusCode: 400,
      statusMessage: 'No hay cobros SEPA pendientes con mandato activo',
    })

  const batchId = uid()
  const msgId = `LEG${Date.now()}`.slice(0, 35)
  const seqOf = new Map<string, 'FRST' | 'RCUR'>()
  const xmlDoc = buildPain008({
    msgId,
    createdAt: new Date(),
    collectionDate: b.collectionDate,
    creditor: { name: s.creditor_name, iban: creditorIban, creditorId: s.creditor_id },
    txs: usable.map((r) => {
      const seq =
        seqOf.get(r.mandate_id) === 'RCUR' ? 'RCUR' : r.sequence === 'RCUR' ? 'RCUR' : 'FRST'
      seqOf.set(r.mandate_id, 'RCUR')
      return {
        endToEnd: r.id.replace(/-/g, '').slice(0, 35),
        cents: r.amount_cents,
        name: r.full_name,
        iban: decryptField(r.iban, 'sepa_mandates.iban'),
        mandateId: r.reference,
        signedAt: r.signed_at,
        concept: r.concept,
        seq,
      }
    }),
  })
  const total = usable.reduce((a, r) => a + r.amount_cents, 0)
  run(
    'INSERT INTO sepa_batches (id, group_id, msg_id, collection_date, total_cents, count, xml) VALUES (?,?,?,?,?,?,?)',
    batchId,
    m.group_id,
    msgId,
    b.collectionDate,
    total,
    usable.length,
    encryptField(xmlDoc, 'sepa_batches.xml'),
  )
  for (const r of usable) {
    run(`UPDATE society_payments SET status = 'remitted', batch_id = ? WHERE id = ?`, batchId, r.id)
    run(`UPDATE sepa_mandates SET sequence = 'RCUR' WHERE id = ?`, r.mandate_id)
    logSociety(m.group_id, r.society_member_id, 'remesa', `Incluido en la remesa ${msgId}`)
  }
  audit(event, {
    groupId: m.group_id,
    area: 'payments',
    action: 'society.sepa.batch',
    entity: 'sepa_batch',
    entityId: batchId,
    summary: `Remesa SEPA ${msgId}: ${usable.length} cobros, ${fmtMoney(total / 100)}, cargo el ${b.collectionDate}`,
  })
  setResponseStatus(event, 201)
  return { data: { id: batchId, msgId, count: usable.length, totalCents: total, skipped } }
})
