/**
 * Vigilancia de las colas de email y push. Una cola está atascada si tiene mensajes pendientes más antiguos que
 * LEGATO_QUEUE_STUCK_MINUTES (30), o si en las últimas 24 h han fallado definitivamente LEGATO_QUEUE_FAILED_ALERT (10)
 * o más. Cada alerta va al log y a Sentry como mucho una vez por hora y cola.
 * La cola de email solo se vigila con transporte configurado: sin él, los emails se quedan pendientes a propósito.
 */
export interface QueueStatus {
  pending: number
  stuck: number
  failed24h: number
  alert: boolean
}

const ALERT_EVERY_MS = 3600e3

function status(table: 'email_outbox' | 'push_outbox'): Omit<QueueStatus, 'alert'> {
  const minutes = Math.max(1, Number(process.env.LEGATO_QUEUE_STUCK_MINUTES || 30))
  const r = one<{ pending: number; stuck: number; failed24h: number }>(
    `SELECT
       COUNT(*) FILTER (WHERE status = 'pending') AS pending,
       COUNT(*) FILTER (WHERE status = 'pending' AND created_at < datetime('now', ?)) AS stuck,
       COUNT(*) FILTER (WHERE status = 'failed' AND created_at >= datetime('now', '-1 day')) AS failed24h
     FROM ${table}`,
    `-${minutes} minutes`,
  )
  return {
    pending: Number(r?.pending ?? 0),
    stuck: Number(r?.stuck ?? 0),
    failed24h: Number(r?.failed24h ?? 0),
  }
}

/** Avisa como mucho una vez por hora y cola; devuelve si se ha avisado ahora. */
function alertOnce(name: string, message: string, data: Record<string, unknown>) {
  const key = `alert_queue_${name}`
  const last = Date.parse(
    one<{ value: string }>('SELECT value FROM app_config WHERE key = ?', key)?.value ?? '',
  )
  if (!Number.isNaN(last) && Date.now() - last < ALERT_EVERY_MS) return false
  run(
    `INSERT INTO app_config (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    key,
    new Date().toISOString(),
  )
  logger.error(message, { queue: name, ...data })
  captureAlert(message, { queue: name, ...data })
  return true
}

export function checkQueues() {
  const failedLimit = Math.max(1, Number(process.env.LEGATO_QUEUE_FAILED_ALERT || 10))
  const out: Record<'email' | 'push', QueueStatus | null> = { email: null, push: null }
  const queues = [
    ['email', 'email_outbox', 'Cola de email atascada', !!mailTransport()],
    ['push', 'push_outbox', 'Cola de push atascada', true],
  ] as const
  for (const [name, table, message, watched] of queues) {
    if (!watched) continue
    const s = status(table)
    const bad = s.stuck > 0 || s.failed24h >= failedLimit
    out[name] = { ...s, alert: bad && alertOnce(name, message, s) }
  }
  return out
}
