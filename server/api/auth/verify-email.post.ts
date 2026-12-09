import { z } from 'zod'

/** Confirma el email con el enlace recibido. No exige sesión: el enlace puede abrirse en otro dispositivo. */
export default defineEventHandler(async (event) => {
  const { token } = await parseBody(event, z.object({ token: z.string().min(10).max(300) }))
  if (!allow(`verify:${clientIp(event)}`, 30, 3600_000)) {
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos' })
  }
  const userId = consumeEmailVerification(token)
  if (!userId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'El enlace no es válido o ha caducado. Pide uno nuevo desde la app',
    })
  }
  return { data: { verified: true, sameUser: getUser(event)?.id === userId } }
})
