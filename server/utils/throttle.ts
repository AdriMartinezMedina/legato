import type { H3Event } from 'h3'

/**
 * Límites de peticiones (ventana fija).
 *
 * Por defecto el contador vive en la base de datos (tabla `rate_limits`), así que lo comparten todas las instancias
 * que usen la misma BD: producción en Vercel con Turso, o varias réplicas detrás de un balanceador. Cada comprobación es
 * un único UPSERT atómico. Con LEGATO_RATE_LIMIT_STORE=memory se usa un contador por proceso (una sola instancia,
 * o pruebas). Las ventanas caducadas se borran en `purgeExpired()`.
 */
export interface Hit {
  ok: boolean
  /** Milisegundos hasta que se reinicia la ventana. */
  retryAfterMs: number
}

const buckets = new Map<string, { n: number; reset: number }>()

/** Contador en memoria del proceso. */
export function hitInMemory(key: string, limit: number, windowMs: number, now = Date.now()): Hit {
  const b = buckets.get(key)
  if (!b || b.reset <= now) {
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k)
    buckets.set(key, { n: 1, reset: now + windowMs })
    return { ok: true, retryAfterMs: windowMs }
  }
  return { ok: ++b.n <= limit, retryAfterMs: b.reset - now }
}

/** Contador compartido en la BD: suma uno y devuelve el total de la ventana en una sola sentencia. */
function hitInDb(key: string, limit: number, windowMs: number, now = Date.now()): Hit {
  const r = one<{ n: number; reset_at: number }>(
    `INSERT INTO rate_limits (key, n, reset_at) VALUES (?, 1, ?)
     ON CONFLICT(key) DO UPDATE SET
       n = CASE WHEN rate_limits.reset_at <= ? THEN 1 ELSE rate_limits.n + 1 END,
       reset_at = CASE WHEN rate_limits.reset_at <= ? THEN excluded.reset_at ELSE rate_limits.reset_at END
     RETURNING n, reset_at`,
    key,
    now + windowMs,
    now,
    now,
  )
  const n = Number(r?.n ?? 1)
  return { ok: n <= limit, retryAfterMs: Math.max(0, Number(r?.reset_at ?? now) - now) }
}

export const rateLimitStore = () =>
  process.env.LEGATO_RATE_LIMIT_STORE === 'memory' ? 'memory' : 'db'

/** Cuenta un intento y dice si se permite, con el tiempo hasta el reinicio de la ventana. */
export function hit(key: string, limit: number, windowMs: number, now = Date.now()): Hit {
  return rateLimitStore() === 'memory'
    ? hitInMemory(key, limit, windowMs, now)
    : hitInDb(key, limit, windowMs, now)
}

/** Igual que `hit`, solo la respuesta: false al superar `limit` dentro de `windowMs`. */
export const allow = (key: string, limit: number, windowMs: number, now = Date.now()) =>
  hit(key, limit, windowMs, now).ok

/** Borra las ventanas caducadas (tareas programadas). */
export function purgeRateLimits(now = Date.now()) {
  if (rateLimitStore() === 'db') run('DELETE FROM rate_limits WHERE reset_at <= ?', now)
}

export const clientIp = (event: H3Event) =>
  getRequestIP(event, { xForwardedFor: process.env.LEGATO_TRUST_PROXY === '1' }) ?? 'unknown'
