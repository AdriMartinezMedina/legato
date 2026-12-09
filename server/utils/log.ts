import type { H3Event } from 'h3'

/**
 * Logs estructurados. En producción (o con LEGATO_LOG_FORMAT=json) cada línea es un JSON con `time`, `level`, `msg`,
 * `requestId` si hay petición, y los campos que se pasen; así se pueden filtrar con jq o enviar a un agregador.
 * En desarrollo se escriben legibles. Los errores se serializan con nombre, mensaje y pila.
 * Los textos se limpian con scrubText (emails, IBAN, tokens): los logs también salen del servidor.
 */
export type LogLevel = 'debug' | 'info' | 'warn' | 'error'

const ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

const json = () =>
  (process.env.LEGATO_LOG_FORMAT || (process.env.NODE_ENV === 'production' ? 'json' : 'pretty')) ===
  'json'
const minLevel = (): LogLevel => {
  const v = process.env.LEGATO_LOG_LEVEL as LogLevel | undefined
  return v && v in ORDER ? v : 'info'
}

function serialize(v: unknown): unknown {
  if (v instanceof Error) {
    const e = v as Error & { statusCode?: number; cause?: unknown }
    return {
      name: e.name,
      message: scrubText(e.message),
      statusCode: e.statusCode,
      stack: e.stack ? scrubText(e.stack) : undefined,
      cause: e.cause ? serialize(e.cause) : undefined,
    }
  }
  return scrubValue(v)
}

export function log(
  level: LogLevel,
  msg: string,
  fields: Record<string, unknown> = {},
  event?: H3Event,
) {
  if (ORDER[level] < ORDER[minLevel()]) return
  const requestId = event?.context.requestId as string | undefined
  const data: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(fields)) if (v !== undefined) data[k] = serialize(v)
  const out = level === 'error' ? console.error : level === 'warn' ? console.warn : console.log
  if (json())
    out(
      JSON.stringify({
        time: new Date().toISOString(),
        level,
        msg: scrubText(msg),
        ...(requestId ? { requestId } : {}),
        ...data,
      }),
    )
  else {
    const extra = Object.entries(data)
      .map(([k, v]) => `${k}=${typeof v === 'string' ? v : JSON.stringify(v)}`)
      .join(' ')
    out(
      `[${level}]${requestId ? ` [${requestId}]` : ''} ${scrubText(msg)}${extra ? ' ' + extra : ''}`,
    )
  }
}

export const logger = {
  debug: (msg: string, fields?: Record<string, unknown>, event?: H3Event) =>
    log('debug', msg, fields, event),
  info: (msg: string, fields?: Record<string, unknown>, event?: H3Event) =>
    log('info', msg, fields, event),
  warn: (msg: string, fields?: Record<string, unknown>, event?: H3Event) =>
    log('warn', msg, fields, event),
  error: (msg: string, fields?: Record<string, unknown>, event?: H3Event) =>
    log('error', msg, fields, event),
}
