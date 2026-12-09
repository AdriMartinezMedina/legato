import type { H3Event } from 'h3'

/**
 * Registro de auditoría por agrupación: quién cambió qué y cuándo en pagos, sociedad, permisos y
 * borrados. Solo se escribe desde el servidor y no hay forma de editarlo ni borrarlo por la API; se
 * purga pasado `LEGATO_AUDIT_DAYS` (730 por defecto).
 */
export type AuditArea = 'payments' | 'society' | 'members' | 'deletions'

export interface AuditEntry {
  groupId: string
  area: AuditArea
  /** Verbo con punto: `payment.update`, `society.mandate.set`… */
  action: string
  entity: string
  entityId?: string | null
  /** Frase legible para la vista del propietario. */
  summary: string
  before?: Record<string, unknown> | null
  after?: Record<string, unknown> | null
}

/** Claves que nunca se guardan con su valor (datos bancarios y secretos). */
const SENSITIVE = /iban|password|token|secret|hash|key$/i

function clean(obj: Record<string, unknown> | null | undefined) {
  if (!obj) return null
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(obj)) {
    if (v === undefined) continue
    out[k] = SENSITIVE.test(k) ? (v == null ? null : '••••') : v
  }
  return out
}

/** Deja solo las claves que cambian entre antes y después (los IBAN y secretos, enmascarados). */
export function auditDiff(
  before: Record<string, unknown> | null | undefined,
  after: Record<string, unknown> | null | undefined,
) {
  if (!before || !after) return { before: clean(before), after: clean(after) }
  const b: Record<string, unknown> = {}
  const a: Record<string, unknown> = {}
  for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) {
    if (after[k] === undefined) continue
    if (JSON.stringify(before[k]) !== JSON.stringify(after[k])) {
      b[k] = before[k]
      a[k] = after[k]
    }
  }
  return { before: clean(b), after: clean(a) }
}

export function audit(event: H3Event, e: AuditEntry) {
  const user = getUser(event)
  const { before, after } = auditDiff(e.before, e.after)
  run(
    `INSERT INTO audit_log (id, group_id, area, action, entity, entity_id, summary, before, after,
       actor_user_id, actor_name, actor_email, via, ip)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    uid(),
    e.groupId,
    e.area,
    e.action,
    e.entity,
    e.entityId ?? null,
    e.summary.slice(0, 300),
    before && Object.keys(before).length ? JSON.stringify(before) : null,
    after && Object.keys(after).length ? JSON.stringify(after) : null,
    user?.id ?? null,
    user?.name ?? null,
    user?.email ?? null,
    (event.context as any).apiUser ? 'api' : 'app',
    clientIp(event),
  )
}

export const purgeAudit = () =>
  run(
    `DELETE FROM audit_log WHERE created_at < strftime('%Y-%m-%dT%H:%M:%fZ', 'now', ?)`,
    `-${Math.max(1, Number(process.env.LEGATO_AUDIT_DAYS) || 730)} days`,
  )

/** Importe con dos decimales y divisa para los resúmenes. */
export const fmtMoney = (amount: number, currency = 'EUR') =>
  `${amount.toLocaleString('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${currency}`

/** Copia solo las claves indicadas de una fila (para el antes/después). */
export const pick = (row: Record<string, unknown> | null | undefined, keys: string[]) =>
  row ? Object.fromEntries(keys.map((k) => [k, row[k] ?? null])) : null
