/** Cierra una sesión concreta del usuario (no la actual: para eso está "Salir"). */
export default defineEventHandler((event) => {
  const { user, token } = requireSession(event)
  const id = getRouterParam(event, 'sessionId')
  const target = all<{ token: string }>(
    'SELECT token FROM sessions WHERE user_id = ?',
    user.id,
  ).find((r) => sessionId(r.token) === id)
  if (!target) throw createError({ statusCode: 404, statusMessage: 'Sesión no encontrada' })
  if (target.token === token)
    throw createError({ statusCode: 400, statusMessage: 'Para cerrar esta sesión usa «Salir»' })
  run('DELETE FROM sessions WHERE token = ?', target.token)
  return { data: { closed: 1 } }
})
