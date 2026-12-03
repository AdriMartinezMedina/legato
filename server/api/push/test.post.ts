export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const devices = one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE user_id = ?', u.id)!.n
  if (!devices)
    throw createError({
      statusCode: 409,
      statusMessage: 'Este usuario no tiene dispositivos registrados',
    })
  const delivered = await pushToUser(u.id, {
    title: 'Legato',
    body: 'Las notificaciones funcionan correctamente.',
    link: '/account',
  })
  return { data: { devices, delivered } }
})
