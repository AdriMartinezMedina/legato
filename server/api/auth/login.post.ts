export default defineEventHandler(async (event) => {
  const { email, password } = await parseBody(event, loginSchema)
  const limit = Number(process.env.LEGATO_LOGIN_LIMIT || 10)
  if (!allow(`login:${clientIp(event)}:${email}`, limit, 15 * 60_000)) {
    setHeader(event, 'retry-after', 900)
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiados intentos. Inténtalo de nuevo en unos minutos',
    })
  }
  const u = one('SELECT * FROM users WHERE email = ?', email)
  if (!u || !verifyPassword(password, u.password_hash)) {
    throw createError({ statusCode: 401, statusMessage: 'Credenciales incorrectas' })
  }
  startSession(event, u.id)
  return { data: { id: u.id, email: u.email, name: u.name, emailVerified: isEmailVerified(u.id) } }
})
