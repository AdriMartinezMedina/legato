export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Offers')
  const offerId = getRouterParam(event, 'offerId')!
  const appId = getRouterParam(event, 'appId')!
  const b = await parseBody(event, applicationUpdateSchema)
  const r = run(
    `UPDATE offer_applications SET status = ? WHERE id = ? AND offer_id = ?
                 AND offer_id IN (SELECT id FROM offers WHERE id = ? AND group_id = ?)`,
    b.status,
    appId,
    offerId,
    offerId,
    m.group_id,
  )
  if (!r.changes) throw createError({ statusCode: 404, statusMessage: 'Candidatura no encontrada' })
  if (b.status === 'selected') {
    const a = one(
      `SELECT a.user_id, o.title FROM offer_applications a JOIN offers o ON o.id = a.offer_id WHERE a.id = ?`,
      appId,
    )!
    notifyUsers([a.user_id], {
      groupId: m.group_id,
      type: 'application_selected',
      title: `Has sido seleccionado: ${a.title}`,
      link: '/offers',
    })
  }
  return { data: { ok: true } }
})
