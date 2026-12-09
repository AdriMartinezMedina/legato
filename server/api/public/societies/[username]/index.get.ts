export default defineEventHandler((event): Api<PublicSociety> => {
  const g = one(
    'SELECT g.id, g.display_name, g.locality, s.welcome, s.public_signup FROM groups g LEFT JOIN society_settings s ON s.group_id = g.id WHERE g.username = ?',
    getRouterParam(event, 'username')!,
  )
  if (!g?.public_signup)
    throw createError({ statusCode: 404, statusMessage: 'Sociedad no encontrada' })
  return {
    data: {
      name: g.display_name,
      locality: g.locality,
      welcome: g.welcome,
      plans: all(
        'SELECT id, name, amount_cents AS amountCents, interval FROM fee_plans WHERE group_id = ? AND active = 1 ORDER BY amount_cents',
        g.id,
      ),
    },
  }
})
