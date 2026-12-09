export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  requireParentalConsent(user)
  const offerId = getRouterParam(event, 'offerId')!
  const b = await parseBody(event, applySchema)
  const o = one('SELECT group_id, status, deadline_at FROM offers WHERE id = ?', offerId)
  if (!o || o.status !== 'open')
    throw createError({ statusCode: 404, statusMessage: 'Vacante no disponible' })
  if (o.deadline_at && o.deadline_at < new Date().toISOString().slice(0, 19)) {
    throw createError({ statusCode: 409, statusMessage: 'Plazo cerrado' })
  }
  if (
    one(
      'SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ? AND left_at IS NULL',
      o.group_id,
      user.id,
    )
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Ya perteneces a esta agrupación' })
  }
  if (
    one('SELECT 1 FROM offer_applications WHERE offer_id = ? AND user_id = ?', offerId, user.id)
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Ya te has postulado' })
  }
  run(
    'INSERT INTO offer_applications (id, offer_id, user_id, message) VALUES (?,?,?,?)',
    uid(),
    offerId,
    user.id,
    b.message ?? null,
  )
  setResponseStatus(event, 201)
  return { data: { ok: true } }
})
