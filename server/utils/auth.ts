import { createHash, createHmac, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'

const COOKIE = 'legato_session'
const SESSION_DAYS = 30

export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}

export function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  if (!salt || !hash) return false
  const a = Buffer.from(hash, 'hex')
  const b = scryptSync(password, salt, 64)
  return a.length === b.length && timingSafeEqual(a, b)
}

export function startSession(event: H3Event, userId: string) {
  const token = randomBytes(32).toString('hex')
  const expires = new Date(Date.now() + SESSION_DAYS * 864e5)
  run(
    'INSERT INTO sessions (token, user_id, expires_at, created_at, user_agent) VALUES (?, ?, ?, ?, ?)',
    token,
    userId,
    expires.toISOString(),
    new Date().toISOString(),
    (getHeader(event, 'user-agent') ?? '').slice(0, 300) || null,
  )
  const secure =
    (process.env.LEGATO_SECURE_COOKIES ?? (process.env.NODE_ENV === 'production' ? '1' : '0')) ===
    '1'
  setCookie(event, COOKIE, token, { httpOnly: true, sameSite: 'lax', secure, path: '/', expires })
}

/** Elimina sesiones caducadas y datos efímeros de OAuth/idempotencia. */
export function purgeExpired() {
  run('DELETE FROM sessions WHERE expires_at < ?', new Date().toISOString())
  run('DELETE FROM oauth_codes WHERE expires_at < ?', Date.now())
  run('DELETE FROM oauth_tokens WHERE refresh_expires_at < ?', Date.now())
  run(`DELETE FROM idempotency_keys WHERE created_at < datetime('now', '-1 day')`)
  run('DELETE FROM password_resets WHERE expires_at < ?', new Date().toISOString())
  // Plazos de conservación publicados en la política de privacidad (ver RETENTION en legal.ts)
  run(
    `DELETE FROM notifications WHERE created_at < datetime('now', ?)`,
    `-${RETENTION.notificationsDays} days`,
  )
  run(
    `DELETE FROM email_outbox WHERE status != 'pending' AND created_at < datetime('now', ?)`,
    `-${RETENTION.emailLogDays} days`,
  )
  run(
    `DELETE FROM push_outbox WHERE status != 'pending' AND created_at < datetime('now', ?)`,
    `-${RETENTION.pushLogDays} days`,
  )
  purgeAudit()
}

const RESET_TTL_MS = 3600_000

const sha256 = (s: string) => createHash('sha256').update(s).digest('hex')

/**
 * Crea un token de recuperación de contraseña (1 h, un solo uso) e invalida los anteriores del usuario.
 * En la BD solo se guarda su hash: quien lea la BD no puede usarlo.
 */
export function createPasswordReset(userId: string) {
  const token = randomBytes(32).toString('hex')
  run('DELETE FROM password_resets WHERE user_id = ?', userId)
  run(
    'INSERT INTO password_resets (token_hash, user_id, expires_at) VALUES (?, ?, ?)',
    sha256(token),
    userId,
    new Date(Date.now() + RESET_TTL_MS).toISOString(),
  )
  return token
}

/** Consume el token y devuelve el usuario, o null si no existe, ha caducado o ya se usó. */
export function consumePasswordReset(token: string): string | null {
  const row = one<{ user_id: string; expires_at: string; used_at: string | null }>(
    'SELECT user_id, expires_at, used_at FROM password_resets WHERE token_hash = ?',
    sha256(token),
  )
  if (!row || row.used_at || row.expires_at < new Date().toISOString()) return null
  // La condición used_at IS NULL evita que dos peticiones simultáneas usen el mismo token
  const ok =
    run(
      `UPDATE password_resets SET used_at = ? WHERE token_hash = ? AND used_at IS NULL`,
      new Date().toISOString(),
      sha256(token),
    ).changes > 0
  return ok ? row.user_id : null
}

// ---------- Verificación del email ----------

const VERIFY_TTL_MS = 3 * 864e5

/**
 * Solo se exige con un transporte de email configurado: sin él nadie podría verificar (desarrollo,
 * demo). Las cuentas creadas antes de esta función se dieron por verificadas al migrar.
 */
export const emailVerificationRequired = () => mailTransport() !== null

export function isEmailVerified(userId: string) {
  if (!emailVerificationRequired()) return true
  return !!one('SELECT 1 FROM users WHERE id = ? AND email_verified_at IS NOT NULL', userId)
}

const verifySig = (userId: string, email: string, exp: number) =>
  createHmac('sha256', appSecret())
    .update(`verify-email:${userId}:${email}:${exp}`)
    .digest('base64url')

/** Token sin estado: va ligado al email actual, así que deja de valer si el email cambia. */
export function emailVerificationToken(userId: string, email: string, now = Date.now()) {
  const exp = now + VERIFY_TTL_MS
  return `${userId}.${exp}.${verifySig(userId, email, exp)}`
}

/** Marca el email como verificado si el token es válido. Devuelve el id del usuario o null. */
export function consumeEmailVerification(token: string): string | null {
  const [userId, expStr, sig] = token.split('.')
  const exp = Number(expStr)
  if (!userId || !sig || !Number.isFinite(exp) || exp < Date.now()) return null
  const u = one<{ email: string }>('SELECT email FROM users WHERE id = ?', userId)
  if (!u) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(verifySig(userId, u.email, exp))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  run(
    'UPDATE users SET email_verified_at = ? WHERE id = ? AND email_verified_at IS NULL',
    new Date().toISOString(),
    userId,
  )
  return userId
}

export function sendEmailVerification(user: { id: string; email: string; name: string }) {
  enqueueEmail({
    to: user.email,
    subject: 'Confirma tu email en Legato',
    text: [
      `Hola, ${user.name}:`,
      'Confirma que este es tu email para crear agrupaciones y recibir los avisos de tus ensayos y conciertos. El enlace caduca en 3 días.',
      'Si no te has registrado en Legato, ignora este mensaje.',
    ].join('\n\n'),
    action: {
      label: 'Confirmar mi email',
      url: `${baseUrl()}/verify-email?token=${emailVerificationToken(user.id, user.email)}`,
    },
  })
}

/** 403 si hace falta verificar el email para continuar. */
export function requireVerifiedEmail(user: AuthUser) {
  if (!isEmailVerified(user.id)) {
    throw createError({
      statusCode: 403,
      statusMessage: 'Confirma tu email antes de continuar. Te hemos enviado un enlace',
      data: { code: 'email_unverified' },
    })
  }
}

export function endSession(event: H3Event) {
  const token = getCookie(event, COOKIE)
  if (token) run('DELETE FROM sessions WHERE token = ?', token)
  deleteCookie(event, COOKIE, { path: '/' })
}

export interface AuthUser {
  id: string
  email: string
  name: string
}

export function getUser(event: H3Event): AuthUser | null {
  const api = (event.context as any).apiUser as AuthUser | undefined
  if (api) return api
  const token = getCookie(event, COOKIE)
  if (!token) return null
  const row = one<AuthUser & { expires_at: string }>(
    `SELECT u.id, u.email, u.name, s.expires_at FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token = ?`,
    token,
  )
  if (!row || row.expires_at < new Date().toISOString()) return null
  return { id: row.id, email: row.email, name: row.name }
}

/**
 * Usuario con sesión de navegador (cookie). Las acciones sensibles de la cuenta no se permiten con
 * una API key ni con un token OAuth.
 */
export function requireSession(event: H3Event): { user: AuthUser; token: string } {
  if ((event.context as any).apiUser)
    throw createError({ statusCode: 403, statusMessage: 'Solo desde la app, con tu sesión' })
  const user = requireUser(event)
  return { user, token: getCookie(event, COOKIE)! }
}

/** Identificador público de una sesión: nunca se expone el token de la cookie. */
export const sessionId = (token: string) => sha256(token).slice(0, 16)

/** En la demo pública, las cuentas de ejemplo no se pueden modificar (las comparten todos). */
export function forbidDemoAccount(user: AuthUser) {
  if (process.env.NUXT_PUBLIC_DEMO && user.email.endsWith('@legato.demo'))
    throw createError({
      statusCode: 403,
      statusMessage:
        'En la demo no se pueden cambiar los datos de acceso de las cuentas de ejemplo',
    })
}

/** Comprueba la contraseña actual, con un límite de intentos por usuario. */
export function requireCurrentPassword(user: AuthUser, password: string) {
  if (!allow(`current-password:${user.id}`, 5, 15 * 60_000))
    throw createError({
      statusCode: 429,
      statusMessage: 'Demasiados intentos. Espera unos minutos',
    })
  const row = one<{ password_hash: string }>(
    'SELECT password_hash FROM users WHERE id = ?',
    user.id,
  )
  if (!row || !verifyPassword(password, row.password_hash))
    throw createError({ statusCode: 400, statusMessage: 'La contraseña actual no es correcta' })
  return row.password_hash
}

// ---------- Cambio de email ----------

const CHANGE_EMAIL_TTL_MS = 864e5

/**
 * Firma ligada al email actual y al hash de la contraseña: el enlace deja de valer si el email ya
 * cambió o si el dueño cambia la contraseña al recibir el aviso.
 */
const changeEmailSig = (
  userId: string,
  oldEmail: string,
  pwHash: string,
  next: string,
  exp: number,
) =>
  createHmac('sha256', appSecret())
    .update(`change-email:${userId}:${oldEmail}:${pwHash}:${next}:${exp}`)
    .digest('base64url')

export function emailChangeToken(
  user: { id: string; email: string },
  pwHash: string,
  next: string,
  now = Date.now(),
) {
  const exp = now + CHANGE_EMAIL_TTL_MS
  const enc = Buffer.from(next).toString('base64url')
  return `${user.id}.${exp}.${enc}.${changeEmailSig(user.id, user.email, pwHash, next, exp)}`
}

/** Devuelve el usuario y el email nuevo si el token es válido; no cambia nada. */
export function readEmailChangeToken(token: string) {
  const [userId, expStr, enc, sig] = token.split('.')
  const exp = Number(expStr)
  if (!userId || !enc || !sig || !Number.isFinite(exp) || exp < Date.now()) return null
  const next = Buffer.from(enc, 'base64url').toString()
  const u = one<{ id: string; email: string; name: string; password_hash: string }>(
    'SELECT id, email, name, password_hash FROM users WHERE id = ?',
    userId,
  )
  if (!u) return null
  const a = Buffer.from(sig)
  const b = Buffer.from(changeEmailSig(u.id, u.email, u.password_hash, next, exp))
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null
  return { user: u, next }
}

/** Aplica el cambio de email (ya verificado) y avisa a la dirección anterior. */
export function applyEmailChange(user: { id: string; email: string; name: string }, next: string) {
  if (one('SELECT 1 FROM users WHERE email = ? AND id <> ?', next, user.id))
    throw createError({ statusCode: 409, statusMessage: 'Ese email ya tiene una cuenta en Legato' })
  run(
    'UPDATE users SET email = ?, email_verified_at = ? WHERE id = ?',
    next,
    new Date().toISOString(),
    user.id,
  )
  enqueueEmail({
    to: user.email,
    subject: 'Tu email de Legato ha cambiado',
    text: [
      `Hola, ${user.name}:`,
      `El email de tu cuenta de Legato es ahora ${next}. Este será el último mensaje que recibas en esta dirección.`,
      'Si no has sido tú, contacta con el soporte de Legato cuanto antes para recuperar la cuenta.',
    ].join('\n\n'),
  })
}

export function requireUser(event: H3Event): AuthUser {
  const user = getUser(event)
  if (!user) throw createError({ statusCode: 401, statusMessage: 'No autenticado' })
  return user
}

export interface Member {
  id: string
  group_id: string
  user_id: string
  role: 'admin' | 'member' | 'guest'
  permissions: string[]
}

/** Resuelve la membresía activa del usuario en el grupo de la ruta (403 si no pertenece). */
export function requireMember(event: H3Event): Member {
  const user = requireUser(event)
  const groupId = getRouterParam(event, 'id')!
  const m = one(
    `SELECT * FROM memberships WHERE group_id = ? AND user_id = ? AND left_at IS NULL`,
    groupId,
    user.id,
  )
  if (!m) throw createError({ statusCode: 403, statusMessage: 'No perteneces a este grupo' })
  return { ...m, permissions: JSON.parse(m.permissions) }
}

/** Solo propietario: admin con lista de permisos vacía o con `Owner`. */
export function requireOwner(event: H3Event): Member {
  const m = requireMember(event)
  if (!(m.role === 'admin' && (m.permissions.length === 0 || m.permissions.includes('Owner')))) {
    throw createError({ statusCode: 403, statusMessage: 'Solo el propietario puede hacer esto' })
  }
  return m
}

/** Admin con permiso `Owner` o el permiso concreto; lista vacía de permisos = admin completo. */
export function requirePermission(event: H3Event, permission: string): Member {
  const m = requireMember(event)
  const ok =
    m.role === 'admin' &&
    (m.permissions.length === 0 ||
      m.permissions.includes('Owner') ||
      m.permissions.includes(permission))
  if (!ok) throw createError({ statusCode: 403, statusMessage: `Permiso requerido: ${permission}` })
  return m
}
