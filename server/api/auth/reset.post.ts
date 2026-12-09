/** Fija una contraseña nueva con un token de recuperación, cierra todas las sesiones y abre una nueva. */
export default defineEventHandler(async (event) => {
  const { token, password } = await parseBody(event, resetPasswordSchema)
  if (!allow(`reset:${clientIp(event)}`, 20, 3600_000)) {
    setHeader(event, 'retry-after', 3600)
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiados intentos. Inténtalo de nuevo más tarde',
    })
  }
  const userId = consumePasswordReset(token)
  if (!userId) {
    throw createError({
      statusCode: 400,
      statusMessage: 'El enlace no es válido o ha caducado. Pide uno nuevo',
    })
  }
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(password), userId)
  run('DELETE FROM sessions WHERE user_id = ?', userId)
  startSession(event, userId)
  const u = one<{ id: string; email: string; name: string }>(
    'SELECT id, email, name FROM users WHERE id = ?',
    userId,
  )!
  return { data: u }
})
