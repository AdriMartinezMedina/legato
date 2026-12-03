import { z } from 'zod'

// Registro dinámico de clientes (RFC 7591): solo clientes públicos con PKCE.
const schema = z.object({
  client_name: z.string().trim().min(1).max(100).default('Cliente MCP'),
  redirect_uris: z.array(z.string().max(500)).min(1).max(10),
})

export default defineEventHandler(async (event) => {
  const parsed = schema.safeParse(await readBody(event))
  if (!parsed.success || !parsed.data.redirect_uris.every(validRedirectUri)) {
    return oauthError(
      event,
      400,
      'invalid_client_metadata',
      'client_name y redirect_uris (https o loopback) son obligatorios',
    )
  }
  const id = 'lgc_' + uid()
  run(
    'INSERT INTO oauth_clients (id, name, redirect_uris) VALUES (?,?,?)',
    id,
    parsed.data.client_name,
    JSON.stringify(parsed.data.redirect_uris),
  )
  setResponseStatus(event, 201)
  return {
    client_id: id,
    client_name: parsed.data.client_name,
    redirect_uris: parsed.data.redirect_uris,
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    token_endpoint_auth_method: 'none',
  }
})
