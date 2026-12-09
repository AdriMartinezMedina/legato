// Disparo externo de las tareas (cron del hosting). Desactivado si no hay LEGATO_CRON_SECRET.
export default defineEventHandler(async (event) => {
  if (!secretMatches(process.env.LEGATO_CRON_SECRET, getHeader(event, 'x-cron-secret')))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { data: await runJobs() }
})
