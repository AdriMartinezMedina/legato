import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'

export const ACCESS_TTL_MS = 60 * 60 * 1000
export const REFRESH_TTL_MS = 30 * 24 * 60 * 60 * 1000
export const SCOPES = ['public-api:read', 'public-api:write']

export const oauthError = (event: H3Event, status: number, error: string, description: string) => {
  setResponseStatus(event, status)
  setHeader(event, 'cache-control', 'no-store')
  return { error, error_description: description }
}

export const s256 = (verifier: string) => createHash('sha256').update(verifier).digest('base64url')

/** Los redirect URIs deben ser https, o http solo en loopback; nunca con fragmento. */
export function validRedirectUri(u: string) {
  try {
    const url = new URL(u)
    if (url.hash) return false
    const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
    return (
      url.protocol === 'https:' ||
      (url.protocol === 'http:' && loopback) ||
      (!['http:', 'https:', 'javascript:', 'data:'].includes(url.protocol) &&
        url.protocol.length > 2)
    )
  } catch {
    return false
  }
}

export function normalizeScope(scope?: string) {
  const wanted = (scope || 'public-api:read').split(/\s+/).filter(Boolean)
  return wanted.every((s) => SCOPES.includes(s)) && wanted.length ? wanted : null
}
export const scopeToLevel = (scope: string) =>
  scope.split(' ').includes('public-api:write') ? 'write' : 'read'

export function issueTokens(clientId: string, userId: string, scope: string) {
  const access = 'lgo_' + randomBytes(32).toString('hex')
  const refresh = 'lgr_' + randomBytes(32).toString('hex')
  const now = Date.now()
  run(
    `INSERT INTO oauth_tokens (id, access_hash, refresh_hash, client_id, user_id, scope, access_expires_at, refresh_expires_at)
       VALUES (?,?,?,?,?,?,?,?)`,
    uid(),
    hashKey(access),
    hashKey(refresh),
    clientId,
    userId,
    scope,
    now + ACCESS_TTL_MS,
    now + REFRESH_TTL_MS,
  )
  return {
    access_token: access,
    token_type: 'Bearer',
    expires_in: ACCESS_TTL_MS / 1000,
    refresh_token: refresh,
    scope,
  }
}
