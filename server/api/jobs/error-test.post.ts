// Comprueba la monitorización: lanza un error de prueba que debe aparecer en el log y en Sentry con su requestId.
// Protegido con LEGATO_CRON_SECRET, como el disparo de tareas; sin él, 404.
import { createHash } from 'node:crypto'

export default defineEventHandler((event) => {
  const secret = process.env.LEGATO_CRON_SECRET
  const given = getHeader(event, 'x-cron-secret') ?? ''
  const h = (s: string) => createHash('sha256').update(s).digest('hex')
  if (!secret || h(given) !== h(secret))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  throw new Error('Error de prueba de la monitorización de Legato')
})
