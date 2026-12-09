/**
 * Errores y registro de peticiones: los errores 5xx van al log estructurado (con requestId) y a Sentry si está
 * configurado. Con LEGATO_ACCESS_LOG=1 se registra además cada petición (método, ruta sin query, estado y duración).
 */
export default defineNitroPlugin((nitroApp) => {
  initMonitoring().catch((e) => logger.error('No se pudo iniciar Sentry', { err: e }))

  nitroApp.hooks.hook('error', (error, { event }) => {
    const status = (error as { statusCode?: number }).statusCode ?? 500
    if (status < 500) return
    logger.error(
      'Error no controlado',
      { err: error, method: event?.method, route: event?.path.split('?')[0], status },
      event,
    )
    captureError(error, event)
  })

  if (process.env.LEGATO_ACCESS_LOG === '1')
    nitroApp.hooks.hook('afterResponse', (event) => {
      const started = event.context.startedAt as number | undefined
      logger.info(
        'petición',
        {
          method: event.method,
          route: event.path.split('?')[0],
          status: getResponseStatus(event),
          ms: started === undefined ? undefined : Math.round(performance.now() - started),
        },
        event,
      )
    })

  nitroApp.hooks.hook('close', () => flushMonitoring())
})
