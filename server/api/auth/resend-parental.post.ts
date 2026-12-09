/** Vuelve a enviar la solicitud de autorización al tutor del menor. */
export default defineEventHandler((event) => {
  const user = requireUser(event)
  if (!parentalConsentPending(user.id)) return { data: { alreadyGranted: true } }
  if (!allow(`resend-parental:${user.id}`, 3, 3600_000)) {
    setHeader(event, 'retry-after', 3600)
    throw createError({
      statusCode: 429,
      statusMessage: 'Ya hemos enviado varias solicitudes. Espera una hora',
    })
  }
  const u = one('SELECT id, name, guardian_name, guardian_email FROM users WHERE id = ?', user.id)!
  sendParentalRequest(u)
  return { data: { sent: true } }
})
