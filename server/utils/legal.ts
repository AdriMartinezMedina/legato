import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

/**
 * Versión de los textos legales (términos y privacidad). Al cambiarlos de forma relevante, sube la
 * versión: cada aceptación queda registrada con la versión vigente en `consents`.
 */
export const LEGAL_VERSION = '2026-12'

/** Edad mínima para consentir el tratamiento de datos sin autorización parental (art. 7 LOPDGDD). */
export const CONSENT_AGE = 14

export type ConsentKind = 'terms' | 'privacy' | 'parental'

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
