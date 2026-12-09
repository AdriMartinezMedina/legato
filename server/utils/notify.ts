interface Note {
  groupId?: string
  type: string
  title: string
  body?: string
  link?: string
}

/** URL pública para enlaces en emails. Nunca se deriva de la cabecera Host (se podría falsificar). */
export const baseUrl = () =>
  (process.env.LEGATO_BASE_URL || 'http://localhost:3000').replace(/\/$/, '')

/**
 * Crea el aviso en la app y encola push y email, cada canal según las preferencias del usuario
 * para la categoría del aviso y los interruptores generales de la cuenta.
 */
export function notifyUsers(userIds: string[], n: Note) {
  const groupName = n.groupId
    ? one<{ name: string }>('SELECT display_name AS name FROM groups WHERE id = ?', n.groupId)?.name
    : undefined
  let pushQueued = false
  const category = categoryOf(n.type)
  for (const userId of new Set(userIds)) {
    const u = one(
      'SELECT email, notify_email, notify_prefs, email_verified_at FROM users WHERE id = ?',
      userId,
    )
    if (!u) continue
    const wants = (ch: NotifyChannel) => wantsNotify(u.notify_prefs, n.type, ch)
    if (wants('app'))
      run(
        'INSERT INTO notifications (id, user_id, group_id, type, title, body, link) VALUES (?,?,?,?,?,?,?)',
        uid(),
        userId,
        n.groupId ?? null,
        n.type,
        n.title,
        n.body ?? null,
        n.link ?? null,
      )
    if (wants('push') && queuePush(userId, { title: n.title, body: n.body, link: n.link }))
      pushQueued = true
    // Solo a emails confirmados: evita escribir a direcciones mal tecleadas o ajenas
    if (u.notify_email && wants('email') && (u.email_verified_at || !emailVerificationRequired())) {
      enqueueEmail({
        to: u.email,
        subject: n.title,
        text: n.body || n.title,
        kind: 'notification',
        action: n.link ? { label: 'Abrir en Legato', url: `${baseUrl()}${n.link}` } : undefined,
        senderName: groupName,
        // La baja del pie solo silencia esta categoría por email
        unsubscribe: category ? `user:${userId}:${category}` : `user:${userId}`,
      })
    }
  }
  if (pushQueued)
    setTimeout(() => flushPush().catch((e) => logger.error('push: fallo al enviar', { err: e })), 0)
}

/** Notifica a los miembros con cuenta; los músicos sin cuenta (placeholder) se ignoran. */
export function notifyMemberships(membershipIds: string[], n: Note, exceptUserId?: string) {
  if (!membershipIds.length) return
  const marks = membershipIds.map(() => '?').join(',')
  const users = all(
    `SELECT user_id FROM memberships WHERE id IN (${marks}) AND user_id IS NOT NULL AND left_at IS NULL`,
    ...membershipIds,
  )
    .map((r) => r.user_id as string)
    .filter((id) => id !== exceptUserId)
  notifyUsers(users, n)
}

/** Convierte una hora local sin offset en una zona horaria a milisegundos epoch. */
export function zonedToEpoch(naive: string, timeZone: string) {
  const wall = (t: number) =>
    Date.parse(
      new Intl.DateTimeFormat('sv-SE', { timeZone, dateStyle: 'short', timeStyle: 'medium' })
        .format(new Date(t))
        .replace(' ', 'T') + 'Z',
    )
  const t0 = Date.parse(naive.replace(/(Z|[+-]\d\d:\d\d)$/, '') + 'Z')
  const first = t0 - (wall(t0) - t0)
  return t0 - (wall(first) - first)
}

/** Recordatorios: sin respuesta a <24 h, y aviso a los confirmados a <2 h. Cada aviso se envía una sola vez. */
export function runReminders(now = Date.now()) {
  const from = new Date(now - 864e5).toISOString().slice(0, 19)
  const to = new Date(now + 3 * 864e5).toISOString().slice(0, 19)
  let sent = 0
  const events = all(
    'SELECT id, group_id, title, starts_at, timezone FROM events WHERE cancelled_at IS NULL AND starts_at BETWEEN ? AND ?',
    from,
    to,
  )
  for (const e of events) {
    const eta = zonedToEpoch(e.starts_at, e.timezone) - now
    if (eta <= 0 || eta > 864e5) continue
    const players = all(
      `SELECT p.membership_id, p.forecast FROM event_players p JOIN memberships m ON m.id = p.membership_id
                         WHERE p.event_id = ? AND m.user_id IS NOT NULL AND m.left_at IS NULL`,
      e.id,
    )
    const link = `/groups/${e.group_id}/events/${e.id}`
    const when = e.starts_at.slice(0, 16).replace('T', ' ')
    for (const [kind, filter, title] of [
      ['rsvp24', (f: string | null) => f === null, `Confirma tu asistencia: ${e.title}`],
      ['soon2', (f: string | null) => f === 'confirmed' && eta <= 2 * 3600e3, `Hoy: ${e.title}`],
    ] as const) {
      const ids = players
        .filter((p) => filter(p.forecast))
        .map((p) => p.membership_id as string)
        .filter(
          (id) =>
            run(
              'INSERT OR IGNORE INTO reminders_sent (event_id, membership_id, kind) VALUES (?,?,?)',
              e.id,
              id,
              kind,
            ).changes > 0,
        )
      notifyMemberships(ids, {
        groupId: e.group_id,
        type: 'reminder',
        title,
        body: `${e.title} · ${when}`,
        link,
      })
      sent += ids.length
    }
  }
  return sent
}

/** Una pasada de las tareas como mucho a la vez entre todas las instancias; caduca sola si la instancia muere. */
const JOBS_LEASE_MS = 10 * 60_000

export async function runJobs() {
  if (!acquireLease('jobs', JOBS_LEASE_MS)) return { skipped: true as const }
  try {
    return await runJobsNow()
  } finally {
    releaseLease('jobs')
  }
}

async function runJobsNow() {
  // Latido: la restauración mensual de la copia (scripts/verify-backup.mjs) mide con él cuánto se ha retrasado la réplica
  run(
    `INSERT INTO app_config (key, value) VALUES ('heartbeat_at', ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
    new Date().toISOString(),
  )
  purgeExpired()
  purgeRateLimits()
  encryptAtRest()
  const reminders = runReminders()
  const emails = await flushOutbox()
  const pushes = await flushPush()
  const files = await processStorage()
  const queues = checkQueues()
  return { reminders, emails, pushes, files, queues }
}
