import { randomUUID } from 'node:crypto'

/**
 * Primer middleware: identifica cada petición con un requestId (cabecera `x-request-id` de la respuesta, logs y
 * errores de Sentry). Detrás de un proxy de confianza se respeta el que llegue, para seguir la petición de punta a punta.
 */
export default defineEventHandler((event) => {
  const incoming =
    process.env.LEGATO_TRUST_PROXY === '1' ? getHeader(event, 'x-request-id') : undefined
  const id = incoming && /^[\w.-]{8,128}$/.test(incoming) ? incoming : randomUUID()
  event.context.requestId = id
  event.context.startedAt = performance.now()
  setHeader(event, 'x-request-id', id)
})
