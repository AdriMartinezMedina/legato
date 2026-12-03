import { randomBytes } from 'node:crypto'
import { z } from 'zod'

const schema = z.object({
  client_id: z.string(),
  redirect_uri: z.string(),
  code_challenge: z.string().regex(/^[A-Za-z0-9\-._~]{43,128}$/),
  scope: z.string().optional(),
  state: z.string().max(500).optional(),
  approve: z.boolean(),
})

export default defineEventHandler(async (event) => {
  requireUser(event)
  const b = await parseBody(event, schema)
  const client = one('SELECT id, redirect_uris FROM oauth_clients WHERE id = ?', b.client_id)
  if (!client || !JSON.parse(client.redirect_uris).includes(b.redirect_uri)) {
    throw createError({ statusCode: 400, statusMessage: 'Cliente o redirect_uri no registrados' })
  }
  const scope = normalizeScope(b.scope)
  if (!scope) throw createError({ statusCode: 400, statusMessage: 'Scope no válido' })
  const url = new URL(b.redirect_uri)
  if (b.state) url.searchParams.set('state', b.state)
  if (!b.approve) {
    url.searchParams.set('error', 'access_denied')
    return { redirect: url.toString() }
  }
  const code = randomBytes(32).toString('hex')
  run(
    'INSERT INTO oauth_codes (code_hash, client_id, user_id, redirect_uri, code_challenge, scope, expires_at) VALUES (?,?,?,?,?,?,?)',
    hashKey(code),
    b.client_id,
    requireUser(event).id,
    b.redirect_uri,
    b.code_challenge,
    scope.join(' '),
    Date.now() + 5 * 60_000,
  )
  url.searchParams.set('code', code)
  return { redirect: url.toString() }
})
