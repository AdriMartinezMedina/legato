export default defineEventHandler(async (event) => {
  const b: Record<string, string> = (await readBody(event)) ?? {}
  const clientId = b.client_id
  const client = clientId
    ? one('SELECT id, redirect_uris FROM oauth_clients WHERE id = ?', clientId)
    : null
  if (!client || !clientId) return oauthError(event, 401, 'invalid_client', 'client_id desconocido')

  if (b.grant_type === 'authorization_code') {
    const row = b.code
      ? one('SELECT * FROM oauth_codes WHERE code_hash = ?', hashKey(b.code))
      : null
    if (row) run('DELETE FROM oauth_codes WHERE code_hash = ?', row.code_hash) // un solo uso
    if (
      !row ||
      row.client_id !== clientId ||
      row.expires_at < Date.now() ||
      row.redirect_uri !== b.redirect_uri
    ) {
      return oauthError(
        event,
        400,
        'invalid_grant',
        'Código no válido, caducado o redirect_uri distinto',
      )
    }
    if (
      !b.code_verifier ||
      !/^[A-Za-z0-9\-._~]{43,128}$/.test(b.code_verifier) ||
      s256(b.code_verifier) !== row.code_challenge
    ) {
      return oauthError(event, 400, 'invalid_grant', 'code_verifier incorrecto')
    }
    setHeader(event, 'cache-control', 'no-store')
    return issueTokens(clientId, row.user_id, row.scope)
  }

  if (b.grant_type === 'refresh_token') {
    const t = b.refresh_token
      ? one('SELECT * FROM oauth_tokens WHERE refresh_hash = ?', hashKey(b.refresh_token))
      : null
    if (!t || t.client_id !== clientId || t.revoked_at || t.refresh_expires_at < Date.now()) {
      // Reutilizar un refresh ya rotado indica robo: se revoca toda la cadena del usuario/cliente.
      if (t?.revoked_at)
        run(
          `UPDATE oauth_tokens SET revoked_at = datetime('now') WHERE user_id = ? AND client_id = ? AND revoked_at IS NULL`,
          t.user_id,
          t.client_id,
        )
      return oauthError(event, 400, 'invalid_grant', 'refresh_token no válido o caducado')
    }
    run(`UPDATE oauth_tokens SET revoked_at = datetime('now') WHERE id = ?`, t.id)
    setHeader(event, 'cache-control', 'no-store')
    return issueTokens(clientId, t.user_id, t.scope)
  }
  return oauthError(event, 400, 'unsupported_grant_type', 'Usa authorization_code o refresh_token')
})
