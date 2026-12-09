export default defineNitroPlugin(() => {
  if (process.env.NODE_ENV === 'production' && !mailTransport() && !process.env.NUXT_PUBLIC_DEMO)
    logger.warn(
      '[mail] Sin LEGATO_MAIL_TRANSPORT: no se envían emails y la verificación de email está desactivada',
    )
  if (
    process.env.NODE_ENV === 'production' &&
    !legalOperator().configured &&
    !process.env.NUXT_PUBLIC_DEMO
  )
    logger.warn(
      '[legal] Faltan LEGATO_LEGAL_NAME, LEGATO_LEGAL_NIF, LEGATO_LEGAL_ADDRESS o LEGATO_LEGAL_EMAIL: las páginas legales no identifican al titular',
    )
  if (
    process.env.NODE_ENV === 'production' &&
    storageKind() === 'inline' &&
    !process.env.NUXT_PUBLIC_DEMO
  )
    logger.warn(
      '[storage] Sin LEGATO_S3_BUCKET: las partituras y los documentos se guardan dentro de la base de datos',
    )
  if (process.env.LEGATO_SCHEDULER === 'off') return
  const tick = () => runJobs().catch((e) => logger.error('jobs: fallo en la pasada', { err: e }))
  setTimeout(tick, 5_000).unref()
  setInterval(tick, 5 * 60_000).unref()
})
