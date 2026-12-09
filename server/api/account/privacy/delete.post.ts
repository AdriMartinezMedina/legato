import { z } from 'zod'

/** Derecho de supresión (art. 17 RGPD): borra la cuenta y anonimiza el historial que queda. */
export default defineEventHandler(async (event) => {
  const { user } = requireSession(event)
  forbidDemoAccount(user)
  const { password } = await parseBody(
    event,
    z.object({
      password: z.string().min(1).max(200),
      confirm: z.literal('BORRAR', { message: 'Escribe BORRAR para confirmar' }),
    }),
  )
  requireCurrentPassword(user, password)
  const r = deleteAccount(user.id)
  endSession(event)
  return { data: r }
})
