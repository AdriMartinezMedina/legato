import { z } from 'zod'

// La clave en claro solo se devuelve en esta respuesta; en BD se guarda su hash.
export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  if ((event.context as any).apiUser)
    throw createError({ statusCode: 403, statusMessage: 'Solo desde sesión web' })
  const b = await parseBody(
    event,
    z.object({
      name: z.string().trim().min(1).max(60),
      scope: z.enum(['read', 'write']).default('read'),
    }),
  )
  const key = newApiKey()
  const id = uid()
  run(
    'INSERT INTO api_keys (id, user_id, name, key_hash, prefix, scope) VALUES (?,?,?,?,?,?)',
    id,
    user.id,
    b.name,
    hashKey(key),
    key.slice(0, 8),
    b.scope,
  )
  setResponseStatus(event, 201)
  return { data: { id, key, scope: b.scope } }
})
