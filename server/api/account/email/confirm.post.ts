import { z } from 'zod'

/** Confirma el email nuevo con el enlace recibido en él. No exige sesión. */
export default defineEventHandler(async (event) => {
  const { token } = await parseBody(event, z.object({ token: z.string().min(10).max(600) }))
  if (!allow(`confirm-email:${clientIp(event)}`, 30, 3600_000))
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos' })
  const t = readEmailChangeToken(token)
  if (!t)
    throw createError({
      statusCode: 400,
      statusMessage:
        'El enlace no es válido o ha caducado. Vuelve a pedir el cambio desde Mi cuenta',
    })
  applyEmailChange(t.user, t.next)
  return { data: { email: t.next } }
})
