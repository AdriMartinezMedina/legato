import { randomBytes } from 'node:crypto'

/**
 * Content-Security-Policy. Los scripts solo pueden venir del propio origen o llevar el nonce de la
 * petición (los que Nuxt escribe en línea para hidratar); nada de `unsafe-inline` ni `eval` en
 * scripts. Los estilos sí admiten `unsafe-inline`: Nuxt incrusta el CSS crítico y Vue escribe
 * atributos `style`, y el riesgo es mucho menor que en scripts.
 *
 * `LEGATO_CSP`: `on` (por defecto), `report-only` (solo informa, para probar un cambio) u `off`.
 * `LEGATO_CSP_REPORT_URI`: adónde envía el navegador los informes de violación (opcional).
 */
export type CspMode = 'on' | 'report-only' | 'off'

export function cspMode(): CspMode {
  const v = (process.env.LEGATO_CSP || 'on').toLowerCase()
  return v === 'off' || v === 'report-only' ? v : 'on'
}

export const cspNonce = () => randomBytes(16).toString('base64')

/** Origen al que el navegador envía los errores (NUXT_PUBLIC_SENTRY_DSN), para permitirlo en connect-src. */
function sentryOrigin() {
  try {
    const dsn = process.env.NUXT_PUBLIC_SENTRY_DSN
    return dsn ? ` ${new URL(dsn).origin}` : ''
  } catch {
    return ''
  }
}

export function pageCsp(nonce: string) {
  const d = [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}'`,
    "style-src 'self' 'unsafe-inline'",
    // data: para el plano exportado/impreso (canvas → PNG) y blob: para descargas generadas
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src 'self'${sentryOrigin()}`,
    "worker-src 'self'",
    "manifest-src 'self'",
    "media-src 'self'",
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-src 'none'",
    "frame-ancestors 'none'",
  ]
  if (process.env.LEGATO_HSTS === '1' || process.env.LEGATO_SECURE_COOKIES === '1')
    d.push('upgrade-insecure-requests')
  if (process.env.LEGATO_CSP_REPORT_URI) d.push(`report-uri ${process.env.LEGATO_CSP_REPORT_URI}`)
  return d.join('; ')
}

/** Las respuestas de la API (JSON, PDF, CSV, iCal) nunca deben ejecutar nada ni enmarcarse. */
export const API_CSP = "default-src 'none'; frame-ancestors 'none'; sandbox"

/** Añade el nonce a cada `<script>` que Nuxt escribe en el HTML (los que ya lo tengan se respetan). */
export const addNonce = (html: string, nonce: string) =>
  html.replace(/<script(?![^>]*\snonce=)(?=[\s>])/g, `<script nonce="${nonce}"`)
