import { createHash, scryptSync, randomBytes, timingSafeEqual } from 'node:crypto'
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
    'INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)',
    token,
    userId,
    expires.toISOString(),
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
