/** Cierra todas las sesiones menos la actual. */
export default defineEventHandler((event) => {
  const { user, token } = requireSession(event)
  const closed = run(
    'DELETE FROM sessions WHERE user_id = ? AND token <> ?',
    user.id,
    token,
  ).changes
  return { data: { closed: Number(closed) } }
})
