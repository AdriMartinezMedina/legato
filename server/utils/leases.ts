import { randomUUID } from 'node:crypto'

/**
 * Coordinación entre instancias que comparten la BD. Un arrendamiento (lease) da a una sola instancia el derecho a
 * hacer algo durante un tiempo; si la instancia muere, caduca solo. Se toma con un UPSERT condicional, así que es
 * atómico también con Turso.
 */
export const instanceId = randomUUID()

/** Intenta tomar (o renovar) el arrendamiento `name` durante `ttlMs`. */
export function acquireLease(name: string, ttlMs: number, now = Date.now()) {
  const r = run(
    `INSERT INTO job_leases (name, owner, expires_at) VALUES (?, ?, ?)
     ON CONFLICT(name) DO UPDATE SET owner = excluded.owner, expires_at = excluded.expires_at
     WHERE job_leases.expires_at <= ? OR job_leases.owner = excluded.owner`,
    name,
    instanceId,
    now + ttlMs,
    now,
  )
  return Number(r.changes) > 0
}

/** Suelta el arrendamiento si es nuestro. */
export function releaseLease(name: string) {
  run('UPDATE job_leases SET expires_at = 0 WHERE name = ? AND owner = ?', name, instanceId)
}

/** Un envío reclamado por una instancia que murió vuelve a la cola pasado este tiempo. */
export const CLAIM_STALE_MS = 10 * 60_000

/**
 * Reclama un mensaje pendiente de una cola (`email_outbox` o `push_outbox`) para enviarlo: solo una instancia lo
 * consigue. Antes devuelve a `pending` los que llevan reclamados demasiado tiempo.
 */
export function claimOutbox(table: 'email_outbox' | 'push_outbox', id: string, now = Date.now()) {
  return (
    Number(
      run(
        `UPDATE ${table} SET status = 'sending', claimed_at = ? WHERE id = ? AND status = 'pending'`,
        now,
        id,
      ).changes,
    ) === 1
  )
}

export function releaseStaleClaims(table: 'email_outbox' | 'push_outbox', now = Date.now()) {
  run(
    `UPDATE ${table} SET status = 'pending' WHERE status = 'sending' AND claimed_at < ?`,
    now - CLAIM_STALE_MS,
  )
}
