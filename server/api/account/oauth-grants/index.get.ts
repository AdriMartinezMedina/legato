export default defineEventHandler((event): Api<OAuthGrant[]> => {
  const u = requireUser(event)
  const rows = all(
    `
    SELECT c.id AS clientId, c.name, t.scope, MIN(t.created_at) AS since, MAX(t.created_at) AS lastIssued
    FROM oauth_tokens t JOIN oauth_clients c ON c.id = t.client_id
    WHERE t.user_id = ? AND t.revoked_at IS NULL AND t.refresh_expires_at > ?
    GROUP BY c.id, t.scope ORDER BY lastIssued DESC`,
    u.id,
    Date.now(),
  )
  return { data: rows }
})
