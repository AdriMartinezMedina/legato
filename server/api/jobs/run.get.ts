// Vercel Cron (crons de vercel.json): GET con `Authorization: Bearer $CRON_SECRET`. Desactivado (404)
// si el proyecto no tiene CRON_SECRET, como la demo.
export default defineEventHandler(async (event) => {
  const given = (getHeader(event, 'authorization') ?? '').replace(/^Bearer\s+/i, '')
  if (!secretMatches(process.env.CRON_SECRET, given))
    throw createError({ statusCode: 404, statusMessage: 'Not found' })
  return { data: await runJobs() }
})
