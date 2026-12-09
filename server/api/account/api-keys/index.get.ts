export default defineEventHandler((event): Api<ApiKeyInfo[]> => {
  const user = requireUser(event)
  return {
    data: all(
      `SELECT id, name, prefix, scope, created_at AS createdAt, last_used_at AS lastUsedAt
                      FROM api_keys WHERE user_id = ? AND revoked_at IS NULL ORDER BY created_at DESC`,
      user.id,
    ),
  }
})
