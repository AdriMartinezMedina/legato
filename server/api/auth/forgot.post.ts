/**
 * Pide un enlace para restablecer la contraseña. Responde siempre igual, exista o no la cuenta,
 * para no revelar qué emails están registrados.
 */
export default defineEventHandler(async (event) => {
  const { email } = await parseBody(event, forgotPasswordSchema)
  const limit = Number(process.env.LEGATO_RESET_LIMIT || 5)
  if (
    !allow(`forgot:ip:${clientIp(event)}`, limit * 4, 3600_000) ||
    !allow(`forgot:email:${email}`, limit, 3600_000)
  ) {
    setHeader(event, 'retry-after', 3600)
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiadas solicitudes. Inténtalo de nuevo más tarde',
    })
  }
  const u = one<{ id: string; name: string }>('SELECT id, name FROM users WHERE email = ?', email)
  if (u) {
    const token = createPasswordReset(u.id)
    const link = `${baseUrl()}/reset-password?token=${token}`
    run(
      'INSERT INTO email_outbox (id, to_email, subject, body) VALUES (?,?,?,?)',
      uid(),
      email,
      'Restablece tu contraseña de Legato',
      [
        `Hola, ${u.name}:`,
        'Hemos recibido una solicitud para restablecer la contraseña de tu cuenta de Legato.',
        `Abre este enlace para elegir una nueva (caduca en 1 hora y solo sirve una vez):\n${link}`,
        'Si no lo has pedido tú, ignora este mensaje: tu contraseña no cambiará.',
      ].join('\n\n'),
    )
  }
  return { data: { ok: true } }
})
