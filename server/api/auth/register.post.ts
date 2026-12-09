export default defineEventHandler(async (event) => {
  const b = await parseBody(event, registerSchema)
  if (
    !allow(`register:${clientIp(event)}`, Number(process.env.LEGATO_REGISTER_LIMIT || 30), 3600_000)
  ) {
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiados registros desde esta dirección',
    })
  }
  if (one('SELECT 1 FROM users WHERE email = ?', b.email)) {
    throw createError({ statusCode: 409, statusMessage: 'El email ya está registrado' })
  }
  const id = uid()
  run(
    `INSERT INTO users (id, email, password_hash, name, minor, guardian_name, guardian_email)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    id,
    b.email,
    hashPassword(b.password),
    b.name,
    b.minor ? 1 : 0,
    b.minor ? b.guardianName! : null,
    b.minor ? b.guardianEmail! : null,
  )
  // Cada aceptación queda registrada con la versión de los textos, la IP y el navegador
  recordConsent(event, id, 'terms')
  recordConsent(event, id, 'privacy')
  startSession(event, id)
  if (emailVerificationRequired()) sendEmailVerification({ id, email: b.email, name: b.name })
  if (b.minor && parentalConsentRequired())
    sendParentalRequest({
      id,
      name: b.name,
      guardian_name: b.guardianName!,
      guardian_email: b.guardianEmail!,
    })
  return { data: { id, email: b.email, name: b.name, ...accountFlags(id) } }
})
