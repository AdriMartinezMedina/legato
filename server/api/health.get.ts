/**
 * Comprobación de salud para el HEALTHCHECK de Docker y la monitorización externa: responde 200 si la base de datos
 * contesta y 503 si no. Pública y sin datos: no revela versión, configuración ni contenido.
 */
export default defineEventHandler((event): { status: 'ok' | 'error' } => {
  try {
    one('SELECT 1 AS ok')
    return { status: 'ok' }
  } catch (e) {
    logger.error('health: la base de datos no responde', { err: e }, event)
    setResponseStatus(event, 503)
    return { status: 'error' }
  }
})
