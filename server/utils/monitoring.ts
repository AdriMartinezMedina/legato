import type { H3Event } from 'h3'

/**
 * Envío de errores a Sentry (o a un servicio compatible como GlitchTip) con SENTRY_DSN.
 * Sin DSN no se carga el SDK. Solo errores: sin trazas de rendimiento, sin recoger datos personales
 * (dataCollection) y cada evento pasa por scrubEvent antes de salir.
 */
type SentryNode = typeof import('@sentry/node')
let sentry: SentryNode | null = null

export const sentryDsn = () => process.env.SENTRY_DSN?.trim() || ''

/**
 * DSN del navegador: NUXT_PUBLIC_SENTRY_DSN o, si falta, el del servidor. La integración de Sentry en Vercel
 * solo crea SENTRY_DSN; el DSN no es secreto (va en el código que descarga el navegador).
 */
export const browserSentryDsn = () => process.env.NUXT_PUBLIC_SENTRY_DSN?.trim() || sentryDsn()

export async function initMonitoring() {
  const dsn = sentryDsn()
  if (!dsn || sentry) return
  const S = await import('@sentry/node')
  S.init({
    dsn,
    environment: process.env.SENTRY_ENVIRONMENT || process.env.NODE_ENV || 'development',
    release: `legato@${useRuntimeConfig().public.version}`,
    // Nada de datos personales: ni usuario, cookies, cabeceras, cuerpos ni parámetros de la URL
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
      databaseQueryData: false,
    },
    // Solo captura de errores: sin trazas (OpenTelemetry ya va desactivado) ni hooks de carga de módulos
    enableRuntimeChannelInjection: false,
    defaultIntegrations: false,
    integrations: [
      S.linkedErrorsIntegration(),
      S.dedupeIntegration(),
      S.onUncaughtExceptionIntegration(),
      S.onUnhandledRejectionIntegration(),
    ],
    beforeSend: (event) => scrubEvent(event),
  })
  sentry = S
  logger.info('Sentry activo', { host: new URL(dsn).host })
}

/** Envía un error con el requestId, el método y la ruta (sin query) de la petición. */
export function captureError(err: unknown, event?: H3Event) {
  if (!sentry) return
  const S = sentry
  S.withScope((scope) => {
    if (event) {
      const requestId = event.context.requestId as string | undefined
      if (requestId) scope.setTag('requestId', requestId)
      scope.setTag('method', event.method)
      scope.setTag('route', event.path.split('?')[0])
    }
    S.captureException(err)
  })
}

/** Alerta operativa (p. ej. una cola atascada): se agrupa por mensaje en Sentry. */
export function captureAlert(message: string, extra: Record<string, unknown> = {}) {
  sentry?.captureMessage(message, { level: 'error', extra })
}

/** Espera a que salgan los eventos pendientes (al parar el servidor o en las pruebas). */
export const flushMonitoring = (ms = 2000) => sentry?.flush(ms) ?? Promise.resolve(true)

/** Servicio de errores para la lista de subencargados: nombre y ubicación a partir del DSN. */
export function monitoringProvider(dsn: string): { name: string; location: string } {
  let host: string
  try {
    host = new URL(dsn).host
  } catch {
    return { name: 'Servicio de registro de errores', location: '—' }
  }
  if (/(^|\.)de\.sentry\.io$/.test(host))
    return { name: 'Functional Software, Inc. (Sentry)', location: 'Alemania (UE)' }
  if (host.endsWith('sentry.io'))
    return {
      name: 'Functional Software, Inc. (Sentry)',
      location: 'EE. UU. (cláusulas contractuales tipo)',
    }
  return { name: host, location: '—' }
}
