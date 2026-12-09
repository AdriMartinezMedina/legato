export default defineEventHandler(async (event) => {
  const { name, email, password } = await parseBody(event, registerSchema)
  if (
    !allow(`register:${clientIp(event)}`, Number(process.env.LEGATO_REGISTER_LIMIT || 30), 3600_000)
  ) {
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiados registros desde esta dirección',
    })
  }
  if (one('SELECT 1 FROM users WHERE email = ?', email)) {
    throw createError({ statusCode: 409, statusMessage: 'El email ya está registrado' })
  }
  const id = uid()
  run(
    'INSERT INTO users (id, email, password_hash, name) VALUES (?, ?, ?, ?)',
    id,
    email,
    hashPassword(password),
    name,
  )
  startSession(event, id)
  if (emailVerificationRequired()) sendEmailVerification({ id, email, name })
  return { data: { id, email, name, emailVerified: isEmailVerified(id) } }
})
