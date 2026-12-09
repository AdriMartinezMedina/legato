/**
 * Baja de un tipo de email. La usan el botón "Cancelar suscripción" del cliente de correo
 * (RFC 8058: POST con `List-Unsubscribe=One-Click`) y la página /unsubscribe. El token va en `?t=`
 * y está firmado con el secreto del servidor, así que no hace falta sesión.
 */
export default defineEventHandler((event) => {
  const t = getQuery(event).t
  const target = typeof t === 'string' ? verifyUnsubscribeToken(t) : null
  if (!target) throw createError({ statusCode: 400, statusMessage: 'Enlace de baja no válido' })
  const done = applyUnsubscribe(target)
  if (!done) throw createError({ statusCode: 404, statusMessage: 'El destinatario ya no existe' })
  return { data: done }
})
