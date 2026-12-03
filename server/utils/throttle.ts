const buckets = new Map<string, { n: number; reset: number }>()

/** Contador de ventana fija en memoria. Devuelve false al superar `limit` dentro de `windowMs`. */
export function allow(key: string, limit: number, windowMs: number, now = Date.now()) {
  const b = buckets.get(key)
  if (!b || b.reset <= now) {
    if (buckets.size > 10_000) for (const [k, v] of buckets) if (v.reset <= now) buckets.delete(k)
    buckets.set(key, { n: 1, reset: now + windowMs })
    return true
  }
  return ++b.n <= limit
}

export const clientIp = (event: any) =>
  getRequestIP(event, { xForwardedFor: process.env.LEGATO_TRUST_PROXY === '1' }) ?? 'unknown'
