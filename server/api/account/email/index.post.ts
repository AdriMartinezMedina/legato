import { z } from 'zod'

/**
 * Pide cambiar el email. Con transporte de email, el cambio solo se aplica al abrir el enlace que
 * llega a la dirección nueva, y se avisa a la actual. Sin transporte (desarrollo, demo) se aplica ya.
 */
export default defineEventHandler(async (event) => {
  const { user } = requireSession(event)
  forbidDemoAccount(user)
  const b = await parseBody(
    event,
    z.object({ email: registerSchema.shape.email, currentPassword: z.string().min(1) }),
  )
  const pwHash = requireCurrentPassword(user, b.currentPassword)
  if (b.email === user.email)
    throw createError({ statusCode: 400, statusMessage: 'Ese ya es tu email' })
  // Se comprueba también al confirmar: entre medias alguien podría registrarse con él
  if (one('SELECT 1 FROM users WHERE email = ?', b.email))
    throw createError({ statusCode: 409, statusMessage: 'Ese email ya tiene una cuenta en Legato' })

  if (!emailVerificationRequired()) {
    applyEmailChange(user, b.email)
    return { data: { changed: true, email: b.email } }
  }
  if (!allow(`change-email:${user.id}`, 5, 3600_000))
    throw createError({ statusCode: 429, statusMessage: 'Demasiadas solicitudes. Espera una hora' })

  const url = `${baseUrl()}/confirm-email?token=${emailChangeToken(user, pwHash, b.email)}`
  enqueueEmail({
    to: b.email,
    subject: 'Confirma tu nuevo email de Legato',
    text: [
      `Hola, ${user.name}:`,
      `Has pedido usar esta dirección en tu cuenta de Legato en lugar de ${user.email}. El enlace caduca en 24 horas.`,
      'Si no lo has pedido tú, ignora este mensaje.',
    ].join('\n\n'),
    action: { label: 'Confirmar el email nuevo', url },
  })
  enqueueEmail({
    to: user.email,
    subject: 'Se ha pedido cambiar el email de tu cuenta',
    text: [
      `Hola, ${user.name}:`,
      `Se ha pedido cambiar el email de tu cuenta de Legato a ${b.email}. No cambiará hasta que se confirme desde esa dirección.`,
      'Si no has sido tú, cambia tu contraseña ahora: el enlace de confirmación dejará de funcionar y se cerrarán las demás sesiones.',
    ].join('\n\n'),
    action: { label: 'Ir a Mi cuenta', url: `${baseUrl()}/account` },
  })
  return { data: { changed: false, pending: b.email } }
})
