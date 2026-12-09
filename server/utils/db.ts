import { DatabaseSync } from 'node:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { randomUUID } from 'node:crypto'
import LibsqlDatabase from 'libsql'

/** Lo que el resto del servidor usa de la BD: igual en node:sqlite y en libsql (ambos síncronos). */
interface Statement {
  all(...params: unknown[]): unknown[]
  get(...params: unknown[]): unknown
  run(...params: unknown[]): { changes: number | bigint; lastInsertRowid: number | bigint }
}
export interface Db {
  exec(sql: string): unknown
  prepare(sql: string): Statement
  close?(): void
}

let db: Db | undefined

/** `LEGATO_DB` con `libsql://`, `http(s)://` o `ws(s)://` es una BD remota (Turso / sqld). */
export const isRemoteDb = (target: string) => /^(libsql|https?|wss?):\/\//.test(target)

/** El servidor de Turso ya no tiene la sesión (stream) de la conexión: caducó o se cerró tras un error. */
const STREAM_GONE = /stream not found|stream expired|STREAM_EXPIRED/i

/**
 * Conexión remota que se reabre una vez si Turso da su sesión por perdida. El error llega antes de ejecutar
 * nada (al preparar la sentencia), así que repetir es seguro. Sin esto, una instancia con la sesión caducada
 * fallaría en todas las peticiones hasta reiniciarse.
 */
export function reconnecting(connect: () => Db): Db {
  let conn = connect()
  const retry = <T>(fn: (c: Db) => T): T => {
    try {
      return fn(conn)
    } catch (e) {
      if (!STREAM_GONE.test(String((e as Error)?.message))) throw e
      try {
        conn.close?.()
      } catch {
        // la conexión vieja ya no sirve; da igual si no cierra bien
      }
      conn = connect()
      return fn(conn)
    }
  }
  return {
    exec: (sql) => retry((c) => c.exec(sql)),
    prepare: (sql) => retry((c) => c.prepare(sql)),
    close: () => conn.close?.(),
  }
}

/**
 * `ALTER TABLE … ADD COLUMN` que tolera carreras: en Vercel arrancan varias instancias a la vez y todas migran
 * la misma BD; si otra añadió la columna entre la comprobación y el ALTER, no es un error. Dice si la añadió.
 */
export function addColumn(d: Db, table: string, col: string, def: string): boolean {
  const have = d
    .prepare(`PRAGMA table_info(${table})`)
    .all()
    .map((c: any) => c.name)
  if (have.includes(col)) return false
  try {
    d.exec(`ALTER TABLE ${table} ADD COLUMN ${col} ${def}`)
    return true
  } catch (e) {
    if (/duplicate column name/i.test(String((e as Error)?.message))) return false
    throw e
  }
}

function open(target: string): Db {
  if (isRemoteDb(target)) {
    // libsql acepta authToken para BD remotas aunque sus tipos no lo declaren
    const options = { authToken: process.env.LEGATO_DB_TOKEN || process.env.TURSO_AUTH_TOKEN }
    return reconnecting(
      () =>
        new LibsqlDatabase(
          target,
          options as ConstructorParameters<typeof LibsqlDatabase>[1],
        ) as unknown as Db,
    )
  }
  if (target !== ':memory:') mkdirSync(dirname(target), { recursive: true })
  const local = new DatabaseSync(target)
  local.exec('PRAGMA journal_mode = WAL')
  // Ajustes que recomienda Litestream: esperar a los bloqueos breves de su lectura en vez de fallar con
  // SQLITE_BUSY, y sincronizar a disco en cada checkpoint (seguro en modo WAL y mucho más rápido)
  local.exec('PRAGMA busy_timeout = 5000')
  local.exec('PRAGMA synchronous = NORMAL')
  return local
}

export const uid = () => randomUUID()

const INSTRUMENTS: [string, string][] = [
  ['flauta', 'Madera'],
  ['oboe', 'Madera'],
  ['clarinete', 'Madera'],
  ['saxofon', 'Madera'],
  ['fagot', 'Madera'],
  ['trompeta', 'Metal'],
  ['trompa', 'Metal'],
  ['trombon', 'Metal'],
  ['bombardino', 'Metal'],
  ['tuba', 'Metal'],
  ['percusion', 'Percusión'],
  ['violin', 'Cuerda'],
  ['viola', 'Cuerda'],
  ['violonchelo', 'Cuerda'],
  ['contrabajo', 'Cuerda'],
  ['soprano', 'Voz'],
  ['alto', 'Voz'],
  ['tenor', 'Voz'],
  ['bajo', 'Voz'],
  ['direccion', 'Dirección'],
]

export function useDb(): Db {
  if (db) return db
  // TURSO_DATABASE_URL (la crea la integración de Turso en Vercel) manda sobre el LEGATO_DB de la imagen
  db = open(process.env.TURSO_DATABASE_URL || process.env.LEGATO_DB || './data/legato.db')
  try {
    migrate(db)
  } catch (e) {
    // No dejar en uso una conexión a medio migrar: la siguiente petición abre otra y vuelve a intentarlo
    const failed = db
    db = undefined
    try {
      failed.close?.()
    } catch {
      // ya falló la migración; el error que importa es ese
    }
    throw e
  }
  return db
}

/** Crea y actualiza el esquema. Idempotente y segura con varias instancias migrando a la vez. */
function migrate(db: Db) {
  db.exec('PRAGMA foreign_keys = ON')
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL,
      name TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS instruments (
      id TEXT PRIMARY KEY, section TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS groups (
      id TEXT PRIMARY KEY, display_name TEXT NOT NULL, username TEXT UNIQUE NOT NULL,
      music_style TEXT, locality TEXT, country TEXT, invite_code TEXT UNIQUE NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS memberships (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      user_id TEXT REFERENCES users(id) ON DELETE CASCADE,
      display_name TEXT NOT NULL, role TEXT NOT NULL DEFAULT 'member',
      permissions TEXT NOT NULL DEFAULT '[]', main_instrument_id TEXT REFERENCES instruments(id),
      registered INTEGER NOT NULL DEFAULT 1,
      joined_at TEXT NOT NULL DEFAULT (datetime('now')), left_at TEXT
    );
    CREATE UNIQUE INDEX IF NOT EXISTS ux_membership_user ON memberships(group_id, user_id) WHERE user_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS events (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      series_id TEXT, type TEXT NOT NULL, title TEXT NOT NULL, description TEXT,
      starts_at TEXT NOT NULL, ends_at TEXT, timezone TEXT NOT NULL DEFAULT 'Europe/Madrid',
      locality TEXT, online INTEGER NOT NULL DEFAULT 0, video_url TEXT, max_attendance INTEGER,
      created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')),
      updated_at TEXT NOT NULL DEFAULT (datetime('now')), cancelled_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_events_group_start ON events(group_id, starts_at);
    CREATE TABLE IF NOT EXISTS event_players (
      event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      membership_id TEXT NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
      forecast TEXT, decline_reason TEXT, decline_note TEXT,
      attended INTEGER, attended_at TEXT, attended_via TEXT, remarks TEXT,
      PRIMARY KEY (event_id, membership_id)
    );
    CREATE TABLE IF NOT EXISTS repertoire (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL, composer TEXT, tags TEXT NOT NULL DEFAULT '[]',
      created_by TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS communications (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      format TEXT NOT NULL, title TEXT NOT NULL, body TEXT, options TEXT NOT NULL DEFAULT '[]',
      anonymous INTEGER NOT NULL DEFAULT 0, closes_at TEXT, created_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS communication_votes (
      communication_id TEXT NOT NULL REFERENCES communications(id) ON DELETE CASCADE,
      membership_id TEXT NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
      option_idx INTEGER NOT NULL, PRIMARY KEY (communication_id, membership_id)
    );
    CREATE TABLE IF NOT EXISTS musician_templates (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE, name TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS template_members (
      template_id TEXT NOT NULL REFERENCES musician_templates(id) ON DELETE CASCADE,
      membership_id TEXT NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
      PRIMARY KEY (template_id, membership_id)
    );
    CREATE TABLE IF NOT EXISTS payments (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      type TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', concept TEXT NOT NULL,
      amount REAL NOT NULL, currency TEXT NOT NULL DEFAULT 'EUR', method TEXT,
      membership_id TEXT REFERENCES memberships(id), event_id TEXT REFERENCES events(id),
      note TEXT, paid_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_payments_group ON payments(group_id, status);
    CREATE TABLE IF NOT EXISTS inventory_items (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      category TEXT NOT NULL, name TEXT NOT NULL, serial TEXT, status TEXT NOT NULL DEFAULT 'available',
      assigned_to TEXT REFERENCES memberships(id), notes TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS inventory_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT, item_id TEXT NOT NULL REFERENCES inventory_items(id) ON DELETE CASCADE,
      membership_id TEXT REFERENCES memberships(id), assigned_at TEXT NOT NULL DEFAULT (datetime('now')), returned_at TEXT
    );
    CREATE TABLE IF NOT EXISTS offers (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL, description TEXT, instrument_id TEXT REFERENCES instruments(id),
      event_id TEXT REFERENCES events(id), status TEXT NOT NULL DEFAULT 'open', deadline_at TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS offer_applications (
      id TEXT PRIMARY KEY, offer_id TEXT NOT NULL REFERENCES offers(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, message TEXT,
      status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (offer_id, user_id)
    );
    CREATE TABLE IF NOT EXISTS stage_layouts (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL, kind TEXT NOT NULL, data TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS api_keys (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL, key_hash TEXT UNIQUE NOT NULL, prefix TEXT NOT NULL, scope TEXT NOT NULL DEFAULT 'read',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), last_used_at TEXT, revoked_at TEXT
    );
    CREATE TABLE IF NOT EXISTS idempotency_keys (
      key TEXT NOT NULL, api_key_id TEXT NOT NULL, status INTEGER NOT NULL, response TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), PRIMARY KEY (key, api_key_id)
    );
    CREATE TABLE IF NOT EXISTS oauth_clients (
      id TEXT PRIMARY KEY, name TEXT NOT NULL, redirect_uris TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS oauth_codes (
      code_hash TEXT PRIMARY KEY, client_id TEXT NOT NULL, user_id TEXT NOT NULL, redirect_uri TEXT NOT NULL,
      code_challenge TEXT NOT NULL, scope TEXT NOT NULL, expires_at INTEGER NOT NULL
    );
    CREATE TABLE IF NOT EXISTS oauth_tokens (
      id TEXT PRIMARY KEY, access_hash TEXT NOT NULL UNIQUE, refresh_hash TEXT NOT NULL UNIQUE, client_id TEXT NOT NULL,
      user_id TEXT NOT NULL, scope TEXT NOT NULL, access_expires_at INTEGER NOT NULL, refresh_expires_at INTEGER NOT NULL,
      revoked_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      group_id TEXT, type TEXT NOT NULL, title TEXT NOT NULL, body TEXT, link TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), read_at TEXT
    );
    CREATE INDEX IF NOT EXISTS ix_notifications_user ON notifications(user_id, read_at, created_at);
    CREATE TABLE IF NOT EXISTS email_outbox (
      id TEXT PRIMARY KEY, to_email TEXT NOT NULL, subject TEXT NOT NULL, body TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER NOT NULL DEFAULT 0, error TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), sent_at TEXT
    );
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL CHECK (kind IN ('web','fcm')), endpoint TEXT NOT NULL UNIQUE,
      p256dh TEXT, auth TEXT, platform TEXT, failures INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_push_user ON push_subscriptions(user_id);
    CREATE TABLE IF NOT EXISTS push_outbox (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      title TEXT NOT NULL, body TEXT, link TEXT, status TEXT NOT NULL DEFAULT 'pending',
      attempts INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS push_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS reminders_sent (
      event_id TEXT NOT NULL, membership_id TEXT NOT NULL, kind TEXT NOT NULL, PRIMARY KEY (event_id, membership_id, kind)
    );
    CREATE TABLE IF NOT EXISTS score_files (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      piece_id TEXT NOT NULL REFERENCES repertoire(id) ON DELETE CASCADE, instrument_id TEXT REFERENCES instruments(id),
      filename TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, uploaded_by TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_scores_piece ON score_files(piece_id);
    CREATE TABLE IF NOT EXISTS subscriptions (
      group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'trial', interval TEXT, tier_max INTEGER,
      stripe_customer TEXT, stripe_subscription TEXT, trial_ends_at TEXT, current_period_end TEXT,
      updated_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS referrals (
      id TEXT PRIMARY KEY, referrer_group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      referred_group_id TEXT NOT NULL UNIQUE REFERENCES groups(id) ON DELETE CASCADE,
      status TEXT NOT NULL DEFAULT 'pending', created_at TEXT NOT NULL DEFAULT (datetime('now')), rewarded_at TEXT
    );
    CREATE TABLE IF NOT EXISTS billing_credits (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      cents INTEGER NOT NULL, reason TEXT NOT NULL, referral_id TEXT,
      created_at TEXT NOT NULL DEFAULT (datetime('now')), used_at TEXT
    );
    CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (datetime('now')));
    CREATE TABLE IF NOT EXISTS society_settings (
      group_id TEXT PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
      creditor_name TEXT, creditor_iban TEXT, creditor_id TEXT, public_signup INTEGER NOT NULL DEFAULT 0, welcome TEXT
    );
    CREATE TABLE IF NOT EXISTS fee_plans (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      name TEXT NOT NULL, amount_cents INTEGER NOT NULL, interval TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS member_fields (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      label TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'text', options TEXT, position INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS society_members (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      full_name TEXT NOT NULL, email TEXT, phone TEXT, nif TEXT, address TEXT,
      status TEXT NOT NULL DEFAULT 'pending', fee_plan_id TEXT REFERENCES fee_plans(id),
      membership_id TEXT REFERENCES memberships(id) ON DELETE SET NULL, user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      custom TEXT NOT NULL DEFAULT '{}', joined_at TEXT, left_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_society_members_group ON society_members(group_id, status);
    CREATE UNIQUE INDEX IF NOT EXISTS ux_society_member_user ON society_members(group_id, user_id) WHERE user_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS society_history (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL, society_member_id TEXT NOT NULL REFERENCES society_members(id) ON DELETE CASCADE,
      action TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS sepa_mandates (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      society_member_id TEXT NOT NULL REFERENCES society_members(id) ON DELETE CASCADE,
      reference TEXT NOT NULL, iban TEXT NOT NULL, holder TEXT NOT NULL, signed_at TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active', sequence TEXT NOT NULL DEFAULT 'FRST',
      created_at TEXT NOT NULL DEFAULT (datetime('now')), UNIQUE (group_id, reference)
    );
    CREATE TABLE IF NOT EXISTS sepa_batches (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      msg_id TEXT NOT NULL, collection_date TEXT NOT NULL, total_cents INTEGER NOT NULL, count INTEGER NOT NULL,
      status TEXT NOT NULL DEFAULT 'generated', xml TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS society_payments (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      society_member_id TEXT NOT NULL REFERENCES society_members(id) ON DELETE CASCADE,
      fee_plan_id TEXT REFERENCES fee_plans(id), period TEXT, concept TEXT NOT NULL, amount_cents INTEGER NOT NULL,
      method TEXT NOT NULL DEFAULT 'transfer', status TEXT NOT NULL DEFAULT 'pending', due_date TEXT NOT NULL,
      paid_at TEXT, batch_id TEXT REFERENCES sepa_batches(id), created_at TEXT NOT NULL DEFAULT (datetime('now')),
      UNIQUE (society_member_id, period)
    );
    CREATE INDEX IF NOT EXISTS ix_society_payments_group ON society_payments(group_id, status);
    CREATE TABLE IF NOT EXISTS board_members (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      society_member_id TEXT REFERENCES society_members(id) ON DELETE SET NULL, name TEXT NOT NULL, role TEXT NOT NULL,
      since TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS society_documents (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL, kind TEXT NOT NULL DEFAULT 'document', visibility TEXT NOT NULL DEFAULT 'admins',
      filename TEXT NOT NULL, size INTEGER NOT NULL, data BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS society_mailings (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      subject TEXT NOT NULL, body TEXT NOT NULL, recipients INTEGER NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS seasons (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      title TEXT NOT NULL, start_at TEXT NOT NULL, end_at TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS event_questions (
      id TEXT PRIMARY KEY, event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
      block TEXT NOT NULL, position INTEGER NOT NULL, title TEXT NOT NULL,
      options TEXT NOT NULL DEFAULT '[]', allow_notes INTEGER NOT NULL DEFAULT 0, multiselect INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS ix_event_questions ON event_questions(event_id);
    CREATE TABLE IF NOT EXISTS event_answers (
      question_id TEXT NOT NULL REFERENCES event_questions(id) ON DELETE CASCADE,
      membership_id TEXT NOT NULL REFERENCES memberships(id) ON DELETE CASCADE,
      answers TEXT NOT NULL DEFAULT '[]', note TEXT, PRIMARY KEY (question_id, membership_id)
    );
    CREATE TABLE IF NOT EXISTS society_mailing_recipients (
      mailing_id TEXT NOT NULL REFERENCES society_mailings(id) ON DELETE CASCADE,
      society_member_id TEXT NOT NULL REFERENCES society_members(id) ON DELETE CASCADE, PRIMARY KEY (mailing_id, society_member_id)
    );
    CREATE TABLE IF NOT EXISTS password_resets (
      token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL, used_at TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS ix_password_resets_user ON password_resets(user_id);
    CREATE TABLE IF NOT EXISTS app_config (key TEXT PRIMARY KEY, value TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS audit_log (
      id TEXT PRIMARY KEY, group_id TEXT NOT NULL REFERENCES groups(id) ON DELETE CASCADE,
      area TEXT NOT NULL, action TEXT NOT NULL, entity TEXT NOT NULL, entity_id TEXT, summary TEXT NOT NULL,
      before TEXT, after TEXT, actor_user_id TEXT, actor_name TEXT, actor_email TEXT, via TEXT NOT NULL, ip TEXT,
      created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS ix_audit_group ON audit_log(group_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS consents (
      id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      kind TEXT NOT NULL, version TEXT NOT NULL, ip TEXT, user_agent TEXT, detail TEXT,
      granted_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE INDEX IF NOT EXISTS ix_consents_user ON consents(user_id, kind);
  `)
  for (const [table, col, def] of [
    ['groups', 'referral_code', 'TEXT'],
    // Email: tipo (transactional | notification | society), botón, nombre del remitente y baja
    // Sesiones: cuándo se abrieron y desde qué navegador, para listarlas en Mi cuenta
    ['sessions', 'created_at', 'TEXT'],
    ['sessions', 'user_agent', 'TEXT'],
    ['email_outbox', 'kind', "TEXT NOT NULL DEFAULT 'transactional'"],
    ['email_outbox', 'action_url', 'TEXT'],
    ['email_outbox', 'action_label', 'TEXT'],
    ['email_outbox', 'sender_name', 'TEXT'],
    ['email_outbox', 'unsubscribe', 'TEXT'],
    ['society_members', 'email_opt_out', 'INTEGER NOT NULL DEFAULT 0'],
    ['score_files', 'classification_source', 'TEXT'],
    ['score_files', 'classification_confidence', 'REAL'],
    // Archivo en el almacenamiento de objetos (server/utils/storage.ts); NULL = bytes en `data`
    ['score_files', 'storage_key', 'TEXT'],
    ['society_documents', 'storage_key', 'TEXT'],
    // Colas: cuándo reclamó el mensaje una instancia para enviarlo (status = 'sending'); ver server/utils/leases.ts
    ['email_outbox', 'claimed_at', 'INTEGER'],
    ['push_outbox', 'claimed_at', 'INTEGER'],
  ]) {
    addColumn(db, table!, col!, def!)
  }
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS ux_groups_referral ON groups(referral_code)')
  for (const [col, def] of [
    ['notify_email', 'INTEGER NOT NULL DEFAULT 1'],
    ['ical_token', 'TEXT'],
    ['notify_push', 'INTEGER NOT NULL DEFAULT 1'],
    // Excepciones por categoría y canal (ver notifyprefs.ts)
    ['notify_prefs', "TEXT NOT NULL DEFAULT '{}'"],
    // Menores de 14 años: datos del tutor y fecha de su autorización (ver legal.ts)
    ['minor', 'INTEGER NOT NULL DEFAULT 0'],
    ['guardian_name', 'TEXT'],
    ['guardian_email', 'TEXT'],
    ['parental_consent_at', 'TEXT'],
  ]) {
    addColumn(db, 'users', col!, def!)
  }
  // Las cuentas anteriores a la verificación de email se dan por verificadas (solo quien añade la columna)
  if (addColumn(db, 'users', 'email_verified_at', 'TEXT'))
    db.exec('UPDATE users SET email_verified_at = created_at')
  for (const [col, def] of [
    ['lat', 'REAL'],
    ['lng', 'REAL'],
    ['qr_token', 'TEXT'],
    ['template_id', 'TEXT'],
  ]) {
    addColumn(db, 'events', col!, def!)
  }
  // Archivos borrados (también en cascada al borrar obras o agrupaciones): su clave se encola y processStorage()
  // la elimina del almacenamiento de objetos
  db.exec(`
    -- Límites de peticiones y arrendamientos compartidos por todas las instancias (throttle.ts y leases.ts)
    CREATE TABLE IF NOT EXISTS rate_limits (key TEXT PRIMARY KEY, n INTEGER NOT NULL, reset_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS job_leases (name TEXT PRIMARY KEY, owner TEXT NOT NULL, expires_at INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS storage_deletions (
      key TEXT PRIMARY KEY, created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
    CREATE TRIGGER IF NOT EXISTS tr_score_files_storage AFTER DELETE ON score_files
      WHEN OLD.storage_key IS NOT NULL
      BEGIN INSERT OR IGNORE INTO storage_deletions (key) VALUES (OLD.storage_key); END;
    CREATE TRIGGER IF NOT EXISTS tr_society_documents_storage AFTER DELETE ON society_documents
      WHEN OLD.storage_key IS NOT NULL
      BEGIN INSERT OR IGNORE INTO storage_deletions (key) VALUES (OLD.storage_key); END;
  `)
  const ins = db.prepare('INSERT OR IGNORE INTO instruments (id, section) VALUES (?, ?)')
  for (const [id, section] of INSTRUMENTS) ins.run(id, section)
}

export const all = <T = any>(sql: string, ...p: any[]) =>
  useDb()
    .prepare(sql)
    .all(...p) as T[]
export const one = <T = any>(sql: string, ...p: any[]) =>
  useDb()
    .prepare(sql)
    .get(...p) as T | undefined
export const run = (sql: string, ...p: any[]) =>
  useDb()
    .prepare(sql)
    .run(...p)
