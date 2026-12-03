import { createHash } from 'node:crypto'

// Disparo externo de las tareas (cron del hosting). Desactivado si no hay LEGATO_CRON_SECRET.
export default defineEventHandler(async (event) => {
  const secret = process.env.LEGATO_CRON_SECRET
  const given = getHeader(event, 'x-cron-secret') ?? ''
  const h = (s: string) => createHash('sha256').update(s).digest('hex')
  if (!secret || h(given) !== h(secret))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { data: await runJobs() }
})
