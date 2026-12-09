/** Sesiones abiertas del usuario, la actual primero. */
export default defineEventHandler((event) => {
  const { user, token } = requireSession(event)
  const rows = all<{ token: string; created_at: string | null; user_agent: string | null }>(
    `SELECT token, created_at, user_agent FROM sessions WHERE user_id = ? AND expires_at > ?
     ORDER BY created_at DESC`,
    user.id,
    new Date().toISOString(),
  )
  return {
    data: rows
      .map((r) => ({
        id: sessionId(r.token),
        current: r.token === token,
        createdAt: r.created_at,
        device: describeUserAgent(r.user_agent),
      }))
      .sort((a, b) => Number(b.current) - Number(a.current)),
  }
})
