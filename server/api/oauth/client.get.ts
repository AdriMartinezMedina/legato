export default defineEventHandler((event) => {
  requireUser(event)
  const q = getQuery(event)
  const client = one(
    'SELECT id, name, redirect_uris FROM oauth_clients WHERE id = ?',
    String(q.client_id ?? ''),
  )
  if (!client || !JSON.parse(client.redirect_uris).includes(String(q.redirect_uri ?? ''))) {
    throw createError({ statusCode: 400, statusMessage: 'Cliente o redirect_uri no registrados' })
  }
  return { data: { name: client.name } }
})
