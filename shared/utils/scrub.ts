/**
 * Limpieza de datos personales y secretos antes de enviar errores a un servicio externo (Sentry/GlitchTip).
 * Se usa en el servidor y en el navegador; sin dependencias para poder probarla sola.
 */

const PATTERNS: [RegExp, string][] = [
  // Emails
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, '[email]'],
  // IBAN (con o sin espacios)
  [/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){2,7}(?:\s?[A-Z0-9]{1,4})?\b/g, '[iban]'],
  // Tokens de portador y claves de la API v1
  [/\bBearer\s+[\w.~+/=-]+/gi, 'Bearer [token]'],
  [/\blg_[a-f0-9]{16,}/g, '[api-key]'],
  // Parámetros con secretos en URLs y textos (token, code, password, secret, key...)
  [
    /([?&;\s](?:token|code|password|pass|secret|key|signature|x-amz-signature|x-amz-credential)=)[^&#\s]+/gi,
    '$1[filtrado]',
  ],
]

/** Sustituye emails, IBAN, tokens y parámetros secretos de un texto. */
export function scrubText(text: string): string {
  let out = text
  for (const [re, rep] of PATTERNS) out = out.replace(re, rep)
  return out
}

const SECRET_HEADERS = new Set([
  'cookie',
  'set-cookie',
  'authorization',
  'x-api-key',
  'x-cron-secret',
  'x-demo-reset-token',
  'proxy-authorization',
])

/** Recorre un valor (objeto, lista o texto) limpiando textos y quitando claves sensibles. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubText(value)
  if (depth > 8 || value === null || typeof value !== 'object') return value
  if (Array.isArray(value)) return value.map((v) => scrubValue(v, depth + 1))
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(value)) {
    const lower = k.toLowerCase()
    if (SECRET_HEADERS.has(lower) || /password|secret|token|iban|cookies?$/.test(lower))
      out[k] = '[filtrado]'
    else out[k] = scrubValue(v, depth + 1)
  }
  return out
}

/** Forma mínima de un evento de Sentry que tocamos (compatible con los tipos de @sentry/node y @sentry/vue). */
interface ScrubbableEvent {
  message?: string
  user?: { id?: string | number } & Record<string, unknown>
  request?: {
    url?: string
    query_string?: unknown
    cookies?: unknown
    data?: unknown
    headers?: Record<string, string>
  } & Record<string, unknown>
  exception?: { values?: { value?: string }[] }
  breadcrumbs?: { message?: string; data?: Record<string, unknown> }[]
  extra?: Record<string, unknown>
  contexts?: Record<string, unknown>
}

/**
 * Prepara un evento para salir hacia el servicio de errores: sin cookies, cabeceras secretas, cuerpo de la
 * petición ni datos del usuario salvo su id, y con los textos limpios.
 */
export function scrubEvent<T extends object>(original: T): T {
  const event = original as ScrubbableEvent
  if (event.message) event.message = scrubText(event.message)
  if (event.user) event.user = event.user.id === undefined ? {} : { id: event.user.id }
  if (event.request) {
    delete event.request.cookies
    delete event.request.data
    if (event.request.url) event.request.url = scrubText(event.request.url)
    if (event.request.query_string) event.request.query_string = '[filtrado]'
    if (event.request.headers)
      event.request.headers = scrubValue(event.request.headers) as Record<string, string>
  }
  for (const ex of event.exception?.values ?? []) if (ex.value) ex.value = scrubText(ex.value)
  for (const b of event.breadcrumbs ?? []) {
    if (b.message) b.message = scrubText(b.message)
    if (b.data) b.data = scrubValue(b.data) as Record<string, unknown>
  }
  if (event.extra) event.extra = scrubValue(event.extra) as Record<string, unknown>
  if (event.contexts) event.contexts = scrubValue(event.contexts) as Record<string, unknown>
  return original
}
