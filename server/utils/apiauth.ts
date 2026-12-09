import { createHash, randomBytes } from 'node:crypto'
import type { H3Event } from 'h3'

const RATE_LIMIT = Number(process.env.LEGATO_RATE_LIMIT || 120)
const hits = new Map<string, { n: number; reset: number }>()

export const hashKey = (k: string) => createHash('sha256').update(k).digest('hex')
export const newApiKey = () => 'lg_' + randomBytes(24).toString('hex')

function extractKey(event: H3Event) {
  const direct = getHeader(event, 'x-api-key')
  if (direct) return direct
  const auth = getHeader(event, 'authorization')
  return auth?.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : undefined
}

/** Autentica con API key y deja usuario, clave y scope en event.context. Los permisos efectivos siguen siendo los del usuario en el grupo. */
export function authenticateApi(event: H3Event, needWrite: boolean) {
  const key = extractKey(event)
  if (!key) {
    setHeader(
      event,
      'www-authenticate',
      `Bearer resource_metadata="${getRequestURL(event).origin}/.well-known/oauth-protected-resource"`,
    )
    throw createError({
      statusCode: 401,
      statusMessage: 'Falta la credencial (x-api-key o Authorization: Bearer)',
    })
  }
  const isOauth = key.startsWith('lgo_')
  const row = isOauth
    ? one(
        `SELECT t.id, t.scope, u.id AS uid, u.email, u.name FROM oauth_tokens t JOIN users u ON u.id = t.user_id
           WHERE t.access_hash = ? AND t.revoked_at IS NULL AND t.access_expires_at > ?`,
        hashKey(key),
        Date.now(),
      )
    : one(
        `SELECT k.id, k.scope, u.id AS uid, u.email, u.name FROM api_keys k JOIN users u ON u.id = k.user_id
           WHERE k.key_hash = ? AND k.revoked_at IS NULL`,
        hashKey(key),
      )
  if (!row) {
    setHeader(
      event,
      'www-authenticate',
      `Bearer resource_metadata="${getRequestURL(event).origin}/.well-known/oauth-protected-resource"`,
    )
    throw createError({ statusCode: 401, statusMessage: 'Credencial no válida o caducada' })
  }

  const now = Date.now()
  const h = hits.get(row.id)
  if (!h || h.reset < now) hits.set(row.id, { n: 1, reset: now + 60_000 })
  else if (++h.n > RATE_LIMIT) {
    setHeader(event, 'retry-after', Math.ceil((h.reset - now) / 1000))
    throw createError({ statusCode: 429, statusMessage: 'Demasiadas peticiones' })
  }
  const level = isOauth ? scopeToLevel(row.scope) : row.scope
  if (needWrite && level !== 'write') {
    throw createError({
      statusCode: 403,
      statusMessage: 'Esta credencial no tiene el scope public-api:write',
    })
  }
  if (!isOauth) run(`UPDATE api_keys SET last_used_at = datetime('now') WHERE id = ?`, row.id)
  const ctx = event.context as any
  ctx.apiUser = { id: row.uid, email: row.email, name: row.name }
  ctx.apiKeyId = row.id
  ctx.apiScope = level
}

/** Envoltorio de los endpoints v1: autenticación, requestId y errores con formato { error, requestId }. */
export function defineV1(
  fn: (event: H3Event) => any,
  opts: { write?: boolean; public?: boolean } = {},
) {
  return defineEventHandler(async (event) => {
    const requestId = (event.context.requestId as string | undefined) ?? uid()
    setHeader(event, 'x-request-id', requestId)
    try {
      if (!opts.public) authenticateApi(event, !!opts.write)
      return await fn(event)
    } catch (e: any) {
      const status = e.statusCode && e.statusCode < 600 ? e.statusCode : 500
      if (status === 500) {
        logger.error('API v1: error interno', { err: e, route: event.path.split('?')[0] }, event)
        captureError(e, event)
      }
      setResponseStatus(event, status)
      return {
        error: status === 500 ? 'Error interno' : e.statusMessage || e.message,
        details: e.data,
        requestId,
      }
    }
  })
}

export const encodeCursor = (...parts: (string | number)[]) =>
  Buffer.from(JSON.stringify(parts)).toString('base64url')
export function decodeCursor(c?: string): any[] | null {
  if (!c) return null
  try {
    const v = JSON.parse(Buffer.from(c, 'base64url').toString())
    return Array.isArray(v) ? v : null
  } catch {
    return null
  }
}
export function pageLimit(q: Record<string, any>) {
  return Math.min(100, Math.max(1, Math.floor(Number(q.limit)) || 20))
}
