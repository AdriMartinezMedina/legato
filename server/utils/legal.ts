import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

/**
 * Versión de los textos legales (términos y privacidad). Al cambiarlos de forma relevante, sube la
 * versión: cada aceptación queda registrada con la versión vigente en `consents`.
 */
export const LEGAL_VERSION = '2026-12'

/** Edad mínima para consentir el tratamiento de datos sin autorización parental (art. 7 LOPDGDD). */
export const CONSENT_AGE = 14

export type ConsentKind = 'terms' | 'privacy' | 'parental' | 'dpa'

export function recordConsent(
  event: H3Event | null,
  userId: string,
  kind: ConsentKind,
  detail?: Record<string, unknown>,
) {
  run(
    'INSERT INTO consents (id, user_id, kind, version, ip, user_agent, detail) VALUES (?,?,?,?,?,?,?)',
    uid(),
    userId,
    kind,
    LEGAL_VERSION,
    event ? clientIp(event) : null,
    event ? (getHeader(event, 'user-agent') ?? '').slice(0, 300) || null : null,
    detail ? JSON.stringify(detail) : null,
  )
}

// ---------- Autorización parental (menores de 14 años) ----------

const PARENTAL_TTL_MS = 30 * 864e5

/** Solo se exige si hay forma de enviar el email al tutor (igual que la verificación del email). */
export const parentalConsentRequired = () => mailTransport() !== null

export function parentalConsentPending(userId: string) {
  if (!parentalConsentRequired()) return false
  return !!one(
    'SELECT 1 FROM users WHERE id = ? AND minor = 1 AND parental_consent_at IS NULL',
    userId,
  )
}

/** Un menor sin autorización de su tutor no puede crear agrupaciones ni unirse a ellas. */
export function requireParentalConsent(user: AuthUser) {
  if (parentalConsentPending(user.id))
    throw createError({
      statusCode: 403,
      statusMessage: 'Falta la autorización de tu madre, padre o tutor',
      data: { code: 'parental_consent_pending' },
    })
}

const parentalSig = (userId: string, guardianEmail: string, exp: number) =>
  createHmac('sha256', appSecret())
    .update(`parental:${userId}:${guardianEmail}:${exp}`)
    .digest('base64url')

/** Token sin estado ligado al email del tutor: si el menor cambia de tutor, los anteriores no sirven. */
export function parentalToken(userId: string, guardianEmail: string, now = Date.now()) {
  const exp = now + PARENTAL_TTL_MS
  return `${userId}.${exp}.${parentalSig(userId, guardianEmail, exp)}`
}

function readParentalToken(token: string) {
  const [userId, expStr, sig] = token.split('.')
  const exp = Number(expStr)
  if (!userId || !sig || !Number.isFinite(exp) || exp < Date.now()) return null
  const u = one<{ id: string; name: string; guardian_name: string; guardian_email: string }>(
    'SELECT id, name, guardian_name, guardian_email FROM users WHERE id = ? AND minor = 1',
    userId,
  )
  if (!u?.guardian_email) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(parentalSig(userId, u.guardian_email, exp))
  return a.length === b.length && timingSafeEqual(a, b) ? u : null
}

/** Nombre del menor, para que el tutor sepa qué autoriza (sin aplicar nada). */
export const previewParentalToken = (token: string) => readParentalToken(token)?.name ?? null

export function consumeParentalToken(event: H3Event, token: string) {
  const u = readParentalToken(token)
  if (!u) return null
  const changed = run(
    `UPDATE users SET parental_consent_at = ? WHERE id = ? AND parental_consent_at IS NULL`,
    new Date().toISOString(),
    u.id,
  ).changes
  if (changed)
    recordConsent(event, u.id, 'parental', {
      guardianName: u.guardian_name,
      guardianEmail: u.guardian_email,
    })
  return { name: u.name }
}

export function sendParentalRequest(user: {
  id: string
  name: string
  guardian_name: string
  guardian_email: string
}) {
  enqueueEmail({
    to: user.guardian_email,
    subject: `${user.name} necesita tu autorización para usar Legato`,
    text: [
      `Hola, ${user.guardian_name}:`,
      `${user.name} se ha registrado en Legato, la aplicación de su banda, coro u orquesta, y nos ha indicado que tiene menos de ${CONSENT_AGE} años y que tú eres su madre, padre o tutor legal.`,
      'Para que pueda unirse a su agrupación necesitamos tu autorización para tratar sus datos (nombre, email, asistencia a ensayos y conciertos, y los avisos que reciba). Puedes leer la política de privacidad antes de decidir.',
      'Si no conoces esta solicitud, ignora este mensaje: la cuenta seguirá sin poder unirse a ninguna agrupación. El enlace caduca en 30 días.',
    ].join('\n\n'),
    action: {
      label: 'Revisar y autorizar',
      url: `${baseUrl()}/parental-consent?token=${parentalToken(user.id, user.guardian_email)}`,
    },
  })
}

/** Estado de la cuenta que la app necesita tras entrar (verificación y autorización parental). */
export const accountFlags = (userId: string) => ({
  emailVerified: isEmailVerified(userId),
  parentalConsentPending: parentalConsentPending(userId),
})

// ---------- Textos legales: titular, plazos y subencargados ----------

/** Plazos de conservación que aplica `purgeExpired()` y que publica la política de privacidad. */
export const RETENTION = {
  sessionDays: 30,
  notificationsDays: 365,
  emailLogDays: 90,
  pushLogDays: 30,
} as const

const env = (k: string) => process.env[k]?.trim() || null
const smtpHost = () => {
  try {
    return new URL(process.env.LEGATO_SMTP_URL || '').hostname || null
  } catch {
    return null
  }
}

/** Datos del titular del servicio (LSSI art. 10 y RGPD art. 13), configurables por entorno. */
export function legalOperator() {
  const o = {
    name: env('LEGATO_LEGAL_NAME'),
    nif: env('LEGATO_LEGAL_NIF'),
    address: env('LEGATO_LEGAL_ADDRESS'),
    email: env('LEGATO_LEGAL_EMAIL'),
    dpoEmail: env('LEGATO_LEGAL_DPO_EMAIL'),
    registry: env('LEGATO_LEGAL_REGISTRY'),
    hosting: env('LEGATO_LEGAL_HOSTING'),
  }
  return { ...o, configured: !!(o.name && o.nif && o.address && o.email) }
}

/**
 * Subencargados reales de esta instalación, según lo que esté configurado: la política de
 * privacidad y el DPA los listan sin que haya que mantener la lista a mano.
 */
/** Nombre legible del proveedor de almacenamiento a partir de su endpoint S3. */
function storageProvider(endpoint: string) {
  let host: string
  try {
    host = new URL(endpoint).host
  } catch {
    return 'Almacenamiento de objetos (S3)'
  }
  if (host.endsWith('r2.cloudflarestorage.com')) return 'Cloudflare, Inc. (R2)'
  if (host.endsWith('amazonaws.com')) return 'Amazon Web Services EMEA SARL (S3)'
  if (host.endsWith('backblazeb2.com')) return 'Backblaze, Inc. (B2)'
  return host
}

/** Ubicación de los archivos: solo se sabe con certeza en la jurisdicción UE de R2 (`<cuenta>.eu.r2…`). */
export function storageLocation(endpoint: string) {
  try {
    return new URL(endpoint).host.endsWith('.eu.r2.cloudflarestorage.com')
      ? 'UE (jurisdicción UE de R2)'
      : '—'
  } catch {
    return '—'
  }
}

/** Turso como base de datos remota: su región sale del host (p. ej. `….aws-eu-west-1.turso.io`). */
export function databaseProvider(url: string) {
  let host: string
  try {
    host = new URL(url).host
  } catch {
    return null
  }
  if (!host.endsWith('.turso.io')) return null
  const region = /\.aws-([a-z]+-[a-z]+-\d+)\.turso\.io$/.exec(host)?.[1]
  const location = !region
    ? '—'
    : region.startsWith('eu-')
      ? `UE (AWS ${region})`
      : `AWS ${region} (cláusulas contractuales tipo)`
  return { name: 'Turso (ChiselStrike, Inc.)', location }
}

export function subprocessors() {
  const out: { name: string; purpose: string; location: string }[] = []
  const database = databaseProvider(process.env.TURSO_DATABASE_URL || process.env.LEGATO_DB || '')
  const hosting = env('LEGATO_LEGAL_HOSTING')
  if (hosting)
    out.push({
      name: hosting,
      purpose: database
        ? 'Alojamiento de la aplicación'
        : 'Alojamiento del servidor y la base de datos',
      location: '—',
    })
  if (database) out.push({ ...database, purpose: 'Base de datos' })
  // Almacenamiento de objetos: archivos (LEGATO_S3_*) y copias de la BD (Litestream)
  const files = storageKind() === 's3'
  const backups = !!process.env.LITESTREAM_REPLICA_URL?.startsWith('s3:')
  if (files || backups)
    out.push({
      name:
        env('LEGATO_LEGAL_STORAGE') ??
        storageProvider(
          (files ? process.env.LEGATO_S3_ENDPOINT : process.env.LITESTREAM_ENDPOINT) ?? '',
        ),
      purpose:
        files && backups
          ? 'Almacenamiento de partituras y documentos, y copias de seguridad'
          : files
            ? 'Almacenamiento de partituras y documentos'
            : 'Copias de seguridad de la base de datos',
      location: storageLocation(
        (files ? process.env.LEGATO_S3_ENDPOINT : process.env.LITESTREAM_ENDPOINT) ?? '',
      ),
    })
  // Registro de errores (Sentry o compatible), del servidor o del navegador
  const errorsDsn = sentryDsn() || browserSentryDsn()
  if (errorsDsn) {
    const p = monitoringProvider(errorsDsn)
    out.push({
      name: env('LEGATO_LEGAL_MONITORING') ?? p.name,
      purpose: 'Registro de errores técnicos (se envían sin datos personales)',
      location: p.location,
    })
  }
  const t = (process.env.LEGATO_MAIL_TRANSPORT || '').toLowerCase()
  const mail: Record<string, { name: string; location: string }> = {
    resend: { name: 'Resend, Inc.', location: 'EE. UU. (cláusulas contractuales tipo)' },
    postmark: {
      name: 'Postmark (ActiveCampaign, LLC)',
      location: 'EE. UU. (cláusulas contractuales tipo)',
    },
    smtp: { name: smtpHost() ?? 'Servidor SMTP', location: '—' },
    webhook: { name: 'Servicio de envío configurado (webhook)', location: '—' },
  }
  if (mail[t]) out.push({ ...mail[t], purpose: 'Envío de emails (avisos, cuenta y comunicados)' })
  if (process.env.STRIPE_SECRET_KEY)
    out.push({
      name: 'Stripe Payments Europe, Ltd.',
      purpose: 'Cobro de las suscripciones de las agrupaciones',
      location: 'Irlanda (UE)',
    })
  if (process.env.LEGATO_FCM_SERVICE_ACCOUNT)
    out.push({
      name: 'Google Firebase Cloud Messaging',
      purpose: 'Notificaciones push en las apps de Android e iOS',
      location: 'EE. UU. (Data Privacy Framework)',
    })
  if (process.env.LEGATO_AI_URL) {
    let host = 'proveedor de IA'
    try {
      host = new URL(process.env.LEGATO_AI_URL).host
    } catch {
      // URL mal escrita: se muestra el nombre genérico
    }
    out.push({
      name: host,
      purpose: 'Clasificar partituras por instrumento (solo el texto de la partitura)',
      location: '—',
    })
  }
  return out
}
