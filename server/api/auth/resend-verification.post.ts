/** Vuelve a enviar el enlace de verificación al email de la sesión. */
export default defineEventHandler((event) => {
  const user = requireUser(event)
  if (isEmailVerified(user.id)) return { data: { alreadyVerified: true } }
  if (!allow(`resend-verification:${user.id}`, 3, 3600_000)) {
    setHeader(event, 'retry-after', 3600)
    throw createError({
      statusCode: 429,
      statusMessage: 'Ya te hemos enviado varios enlaces. Revisa el spam o espera una hora',
    })
  }
  sendEmailVerification(user)
  return { data: { sent: true } }
})
