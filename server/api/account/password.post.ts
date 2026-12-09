import { z } from 'zod'

/** Cambia la contraseña con la actual, cierra el resto de sesiones y avisa por email. */
export default defineEventHandler(async (event) => {
  const { user, token } = requireSession(event)
  forbidDemoAccount(user)
  const b = await parseBody(
    event,
    z.object({ currentPassword: z.string().min(1), newPassword: registerSchema.shape.password }),
  )
  requireCurrentPassword(user, b.currentPassword)
  if (b.currentPassword === b.newPassword)
    throw createError({
      statusCode: 400,
      statusMessage: 'La contraseña nueva es igual a la actual',
    })
  run('UPDATE users SET password_hash = ? WHERE id = ?', hashPassword(b.newPassword), user.id)
  const closed = run(
    'DELETE FROM sessions WHERE user_id = ? AND token <> ?',
    user.id,
    token,
  ).changes
  enqueueEmail({
    to: user.email,
    subject: 'Tu contraseña de Legato ha cambiado',
    text: [
      `Hola, ${user.name}:`,
      'La contraseña de tu cuenta de Legato se acaba de cambiar y se ha cerrado la sesión en el resto de dispositivos.',
      'Si no has sido tú, recupera el acceso ahora con «¿La has olvidado?» en la pantalla de entrada.',
    ].join('\n\n'),
    action: { label: 'Recuperar el acceso', url: `${baseUrl()}/forgot-password` },
  })
  return { data: { closedSessions: Number(closed) } }
})
