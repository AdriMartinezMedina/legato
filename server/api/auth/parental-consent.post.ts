import { z } from 'zod'

/**
 * El tutor abre el enlace de su email. Con `preview: true` solo devuelve el nombre del menor (para
 * que sepa qué autoriza); sin él, registra la autorización. No necesita sesión: el token va firmado.
 */
export default defineEventHandler(async (event) => {
  const { token, preview } = await parseBody(
    event,
    z.object({ token: z.string().min(10).max(300), preview: z.boolean().optional() }),
  )
  if (!allow(`parental:${clientIp(event)}`, 20, 3600_000))
    throw createError({ statusCode: 429, statusMessage: 'Demasiados intentos' })
  const bad = () =>
    createError({ statusCode: 400, statusMessage: 'El enlace no es válido o ha caducado' })
  if (preview) {
    const name = previewParentalToken(token)
    if (!name) throw bad()
    return { data: { name } }
  }
  const r = consumeParentalToken(event, token)
  if (!r) throw bad()
  return { data: r }
})
