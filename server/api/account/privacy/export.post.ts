import { z } from 'zod'

/**
 * Derecho de acceso y portabilidad (arts. 15 y 20 RGPD): descarga en JSON de todos los datos de la
 * cuenta. Pide la contraseña porque incluye datos bancarios completos (mandatos SEPA del socio).
 */
export default defineEventHandler(async (event) => {
  const { user } = requireSession(event)
  const { password } = await parseBody(event, z.object({ password: z.string().min(1).max(200) }))
  requireCurrentPassword(user, password)
  if (!allow(`export:${user.id}`, 5, 3600_000))
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiadas exportaciones. Espera una hora',
    })
  const data = exportUserData(user.id)!
  setHeaders(event, {
    'content-type': 'application/json; charset=utf-8',
    'content-disposition': `attachment; filename="legato-mis-datos-${data.exportedAt.slice(0, 10)}.json"`,
  })
  return JSON.stringify(data, null, 2)
})
