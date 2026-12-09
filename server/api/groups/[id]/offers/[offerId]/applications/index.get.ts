export default defineEventHandler((event): Api<OfferApplication[]> => {
  const m = requirePermission(event, 'Offers')
  const offerId = getRouterParam(event, 'offerId')!
  if (!one('SELECT 1 FROM offers WHERE id = ? AND group_id = ?', offerId, m.group_id)) {
    throw createError({ statusCode: 404, statusMessage: 'Vacante no encontrada' })
  }
  return {
    data: all(
      `SELECT a.id, u.name, u.email, a.message, a.status, a.created_at AS createdAt
                      FROM offer_applications a JOIN users u ON u.id = a.user_id WHERE a.offer_id = ? ORDER BY a.created_at`,
      offerId,
    ),
  }
})
