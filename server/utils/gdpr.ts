/**
 * Derechos RGPD de acceso/portabilidad (exportar mis datos) y supresión (borrar mi cuenta).
 *
 * Al borrar la cuenta, los datos personales desaparecen, pero el historial de las agrupaciones se
 * conserva anonimizado («Exmiembro»): la asistencia, los pagos o las votaciones siguen contando en
 * sus estadísticas y cuentas, sin que se pueda saber quién era. Las fichas de socio pertenecen a la
 * sociedad (obligaciones contables y estatutarias): se desvinculan de la cuenta pero no se borran.
 */
export const ANON_NAME = 'Exmiembro'

const ownerSql = `m.role = 'admin' AND (m.permissions = '[]' OR m.permissions LIKE '%"Owner"%')`

export interface DeletionPlan {
  /** Agrupaciones que impiden el borrado hasta que se resuelva el motivo. */
  blockers: { groupId: string; name: string; reason: string }[]
  /** Agrupaciones en las que solo queda esta persona: se borran con la cuenta. */
  groupsToDelete: { groupId: string; name: string; hasSociety: boolean }[]
}

export function deletionPlan(userId: string): DeletionPlan {
  const plan: DeletionPlan = { blockers: [], groupsToDelete: [] }
  const owned = all<{ group_id: string; name: string }>(
    `SELECT m.group_id, g.display_name AS name FROM memberships m JOIN groups g ON g.id = m.group_id
     WHERE m.user_id = ? AND m.left_at IS NULL AND ${ownerSql}`,
    userId,
  )
  for (const g of owned) {
    const otherOwners = one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM memberships m WHERE m.group_id = ? AND m.left_at IS NULL
       AND m.user_id IS NOT NULL AND m.user_id != ? AND ${ownerSql}`,
      g.group_id,
      userId,
    )!.n
    if (otherOwners) continue
    const others = one<{ n: number }>(
      `SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND left_at IS NULL
       AND user_id IS NOT NULL AND user_id != ?`,
      g.group_id,
      userId,
    )!.n
    const paid = one(
      `SELECT 1 FROM subscriptions WHERE group_id = ? AND stripe_subscription IS NOT NULL
       AND status IN ('active', 'past_due')`,
      g.group_id,
    )
    if (others)
      plan.blockers.push({
        groupId: g.group_id,
        name: g.name,
        reason: 'Eres su único propietario: nombra antes a otro músico propietario',
      })
    else if (paid)
      plan.blockers.push({
        groupId: g.group_id,
        name: g.name,
        reason: 'Tiene una suscripción de pago activa: cancélala antes en «Plan»',
      })
    else
      plan.groupsToDelete.push({
        groupId: g.group_id,
        name: g.name,
        hasSociety: !!one('SELECT 1 FROM society_members WHERE group_id = ?', g.group_id),
      })
  }
  return plan
}

/** Borra la cuenta. Lanza 409 si algo lo impide (ver `deletionPlan`). */
export function deleteAccount(userId: string) {
  const plan = deletionPlan(userId)
  if (plan.blockers.length)
    throw createError({
      statusCode: 409,
      statusMessage: 'Antes de borrar tu cuenta resuelve lo pendiente en tus agrupaciones',
      data: { blockers: plan.blockers },
    })
  const u = one<{ email: string; name: string }>(
    'SELECT email, name FROM users WHERE id = ?',
    userId,
  )
  if (!u) return null
  const db = useDb()
  db.exec('BEGIN')
  try {
    for (const g of plan.groupsToDelete) run('DELETE FROM groups WHERE id = ?', g.groupId)
    const mids = all<{ id: string }>('SELECT id FROM memberships WHERE user_id = ?', userId).map(
      (r) => r.id,
    )
    for (const id of mids)
      run(
        `DELETE FROM event_players WHERE membership_id = ? AND event_id IN
         (SELECT id FROM events WHERE starts_at > datetime('now'))`,
        id,
      )
    // El historial queda en la agrupación, sin nada que identifique a la persona
    run(
      `UPDATE memberships SET user_id = NULL, display_name = ?, registered = 0, role = 'member',
       permissions = '[]', left_at = COALESCE(left_at, datetime('now')) WHERE user_id = ?`,
      ANON_NAME,
      userId,
    )
    for (const id of mids)
      run(
        `UPDATE event_players SET decline_note = NULL, remarks = NULL WHERE membership_id = ?`,
        id,
      )
    for (const id of mids) run('UPDATE event_answers SET note = NULL WHERE membership_id = ?', id)
    run('UPDATE society_members SET user_id = NULL, membership_id = NULL WHERE user_id = ?', userId)
    for (const t of ['events', 'repertoire', 'communications'])
      run(`UPDATE ${t} SET created_by = NULL WHERE created_by = ?`, userId)
    run('UPDATE score_files SET uploaded_by = NULL WHERE uploaded_by = ?', userId)
    run(
      `UPDATE audit_log SET actor_user_id = NULL, actor_name = ?, actor_email = NULL, ip = NULL
       WHERE actor_user_id = ?`,
      ANON_NAME,
      userId,
    )
    run('DELETE FROM oauth_codes WHERE user_id = ?', userId)
    run('DELETE FROM oauth_tokens WHERE user_id = ?', userId)
    run(`DELETE FROM email_outbox WHERE to_email = ? AND status != 'sent'`, u.email)
    // Sesiones, avisos, claves API, dispositivos push, candidaturas y consentimientos: en cascada
    run('DELETE FROM users WHERE id = ?', userId)
    db.exec('COMMIT')
  } catch (e) {
    db.exec('ROLLBACK')
    throw e
  }
  enqueueEmail({
    to: u.email,
    subject: 'Tu cuenta de Legato se ha borrado',
    text: [
      `Hola, ${u.name}:`,
      'Hemos borrado tu cuenta de Legato y tus datos personales, como pediste. Tus agrupaciones conservan el historial (asistencia, pagos) de forma anónima.',
      'Si no has sido tú, contacta con el soporte cuanto antes.',
    ].join('\n\n'),
  })
  return { deletedGroups: plan.groupsToDelete.map((g) => g.name) }
}

const json = (s: string | null) => (s ? JSON.parse(s) : null)

/** Todos los datos personales de la cuenta, en un JSON legible y reutilizable (portabilidad). */
export function exportUserData(userId: string) {
  const user = one(
    `SELECT id, name, email, created_at, email_verified_at, notify_email, notify_push, notify_prefs,
       minor, guardian_name, guardian_email, parental_consent_at FROM users WHERE id = ?`,
    userId,
  )
  if (!user) return null
  const memberships = all(
    `SELECT m.id, g.display_name AS group_name, m.display_name, m.role, m.permissions,
       m.main_instrument_id AS instrument, m.joined_at, m.left_at
     FROM memberships m JOIN groups g ON g.id = m.group_id WHERE m.user_id = ?`,
    userId,
  ).map((m) => ({
    group: m.group_name,
    displayName: m.display_name,
    role: m.role,
    permissions: json(m.permissions),
    instrument: m.instrument,
    joinedAt: m.joined_at,
    leftAt: m.left_at,
    events: all(
      `SELECT e.title, e.type, e.starts_at AS startsAt, p.forecast, p.decline_reason AS declineReason,
         p.decline_note AS declineNote, p.attended, p.attended_at AS attendedAt, p.remarks
       FROM event_players p JOIN events e ON e.id = p.event_id WHERE p.membership_id = ?
       ORDER BY e.starts_at`,
      m.id,
    ),
    eventAnswers: all(
      `SELECT e.title AS event, q.title AS question, a.answers, a.note
       FROM event_answers a JOIN event_questions q ON q.id = a.question_id
       JOIN events e ON e.id = q.event_id WHERE a.membership_id = ?`,
      m.id,
    ).map((a) => ({ ...a, answers: json(a.answers) })),
    surveyVotes: all(
      `SELECT c.title, c.options, v.option_idx FROM communication_votes v
       JOIN communications c ON c.id = v.communication_id WHERE v.membership_id = ?`,
      m.id,
    ).map((v) => ({ survey: v.title, option: json(v.options)?.[v.option_idx] ?? v.option_idx })),
    payments: all(
      `SELECT type, concept, amount, currency, status, method, paid_at AS paidAt,
         created_at AS createdAt FROM payments WHERE membership_id = ? ORDER BY created_at`,
      m.id,
    ),
    inventory: all(
      `SELECT i.category, i.name, i.serial, h.assigned_at AS assignedAt, h.returned_at AS returnedAt
       FROM inventory_history h JOIN inventory_items i ON i.id = h.item_id WHERE h.membership_id = ?`,
      m.id,
    ),
  }))
  const society = all(
    `SELECT s.*, g.display_name AS group_name, fp.name AS plan FROM society_members s
     JOIN groups g ON g.id = s.group_id LEFT JOIN fee_plans fp ON fp.id = s.fee_plan_id
     WHERE s.user_id = ?`,
    userId,
  ).map((s) => ({
    society: s.group_name,
    fullName: s.full_name,
    email: s.email,
    phone: s.phone,
    nif: s.nif,
    address: s.address,
    status: s.status,
    plan: s.plan,
    joinedAt: s.joined_at,
    leftAt: s.left_at,
    customFields: json(s.custom),
    mandates: all(
      'SELECT reference, iban, holder, signed_at, status FROM sepa_mandates WHERE society_member_id = ?',
      s.id,
    ).map((md) => ({
      reference: md.reference,
      iban: decryptField(md.iban, 'sepa_mandates.iban'),
      holder: md.holder,
      signedAt: md.signed_at,
      status: md.status,
    })),
    payments: all(
      `SELECT concept, period, amount_cents AS amountCents, method, status, due_date AS dueDate,
         paid_at AS paidAt FROM society_payments WHERE society_member_id = ? ORDER BY due_date`,
      s.id,
    ),
  }))
  return {
    exportedAt: new Date().toISOString(),
    format: 'legato-export/1',
    account: {
      id: user.id,
      name: user.name,
      email: user.email,
      createdAt: user.created_at,
      emailVerifiedAt: user.email_verified_at,
      notifications: {
        email: !!user.notify_email,
        push: !!user.notify_push,
        channels: notifyMatrix(user.notify_prefs),
      },
      minor: !!user.minor,
      guardian: user.minor ? { name: user.guardian_name, email: user.guardian_email } : null,
      parentalConsentAt: user.parental_consent_at,
    },
    consents: all(
      `SELECT kind, version, granted_at AS grantedAt, ip, user_agent AS userAgent, detail
       FROM consents WHERE user_id = ? ORDER BY granted_at`,
      userId,
    ).map((c) => ({ ...c, detail: json(c.detail) })),
    sessions: all(
      `SELECT created_at AS createdAt, expires_at AS expiresAt, user_agent AS userAgent
       FROM sessions WHERE user_id = ?`,
      userId,
    ),
    apiKeys: all(
      `SELECT name, prefix, scope, created_at AS createdAt, last_used_at AS lastUsedAt,
         revoked_at AS revokedAt FROM api_keys WHERE user_id = ?`,
      userId,
    ),
    connectedApps: all(
      `SELECT c.name, t.scope, t.created_at AS createdAt, t.revoked_at AS revokedAt
       FROM oauth_tokens t JOIN oauth_clients c ON c.id = t.client_id WHERE t.user_id = ?`,
      userId,
    ),
    pushDevices: all(
      'SELECT kind, platform, created_at AS createdAt FROM push_subscriptions WHERE user_id = ?',
      userId,
    ),
    memberships,
    society,
    offerApplications: all(
      `SELECT o.title AS offer, g.display_name AS "group", a.message, a.status, a.created_at AS createdAt
       FROM offer_applications a JOIN offers o ON o.id = a.offer_id JOIN groups g ON g.id = o.group_id
       WHERE a.user_id = ?`,
      userId,
    ),
    notifications: all(
      `SELECT type, title, body, link, created_at AS createdAt, read_at AS readAt
       FROM notifications WHERE user_id = ? ORDER BY created_at`,
      userId,
    ),
    actionsInAuditLog: all(
      `SELECT g.display_name AS "group", a.action, a.summary, a.via, a.created_at AS createdAt
       FROM audit_log a JOIN groups g ON g.id = a.group_id WHERE a.actor_user_id = ?
       ORDER BY a.created_at`,
      userId,
    ),
  }
}
