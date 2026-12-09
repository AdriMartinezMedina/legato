import { z } from 'zod'

export const cleanStr = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .optional()
    .transform((v) => v || undefined)

export const socioFields = {
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email().max(160),
  phone: cleanStr(40),
  nif: cleanStr(20),
  address: cleanStr(200),
}

const OVERDUE = `EXISTS (SELECT 1 FROM society_payments p WHERE p.society_member_id = sm.id AND p.status IN ('pending','failed') AND p.due_date < ?)`

export function serializeSocio(r: any) {
  const mandate = one(
    `SELECT reference, iban, status, sequence, signed_at FROM sepa_mandates WHERE society_member_id = ? AND status = 'active' ORDER BY created_at DESC LIMIT 1`,
    r.id,
  )
  return {
    id: r.id,
    fullName: r.full_name,
    email: r.email,
    /** Se dio de baja de los comunicados con el enlace del email. Se reinicia si cambia el email. */
    emailOptOut: !!r.email_opt_out,
    phone: r.phone,
    nif: r.nif,
    address: r.address,
    status: r.status,
    feePlanId: r.fee_plan_id,
    feePlanName: r.plan_name ?? null,
    membershipId: r.membership_id,
    userId: r.user_id,
    custom: JSON.parse(r.custom || '{}'),
    joinedAt: r.joined_at,
    leftAt: r.left_at,
    createdAt: r.created_at,
    upToDate: !one(
      `SELECT 1 FROM society_payments WHERE society_member_id = ? AND status IN ('pending','failed') AND due_date < ?`,
      r.id,
      today(),
    ),
    mandate: mandate
      ? {
          reference: mandate.reference,
          iban: maskIban(decryptField(mandate.iban, 'sepa_mandates.iban')),
          sequence: mandate.sequence,
          signedAt: mandate.signed_at,
        }
      : null,
  }
}

export const SOCIO_SELECT = `SELECT sm.*, fp.name AS plan_name FROM society_members sm LEFT JOIN fee_plans fp ON fp.id = sm.fee_plan_id`

export function loadSocio(groupId: string, sid: string) {
  const r = one(`${SOCIO_SELECT} WHERE sm.id = ? AND sm.group_id = ?`, sid, groupId)
  if (!r) throw createError({ statusCode: 404, statusMessage: 'Socio no encontrado' })
  return r
}

export const overdueSql = OVERDUE

export const DOC_VISIBILITY = ['admins', 'board', 'members']

/** Nivel de acceso del usuario a los documentos de una sociedad: admin con permiso, junta, socio activo o nada. */
export function documentAccess(
  groupId: string,
  userId: string,
): 'admin' | 'board' | 'member' | null {
  const ms = one(
    'SELECT role, permissions FROM memberships WHERE group_id = ? AND user_id = ? AND left_at IS NULL',
    groupId,
    userId,
  )
  if (ms?.role === 'admin') {
    const p = JSON.parse(ms.permissions) as string[]
    if (!p.length || p.includes('Owner') || p.includes('Society')) return 'admin'
  }
  const s = one(
    `SELECT id FROM society_members WHERE group_id = ? AND user_id = ? AND status = 'active'`,
    groupId,
    userId,
  )
  if (!s) return null
  return one(
    'SELECT 1 FROM board_members WHERE group_id = ? AND society_member_id = ?',
    groupId,
    s.id,
  )
    ? 'board'
    : 'member'
}

export const canSeeDoc = (access: ReturnType<typeof documentAccess>, visibility: string) =>
  access === 'admin' ||
  (access === 'board' && visibility !== 'admins') ||
  (access === 'member' && visibility === 'members')

/** Valida los campos personalizados contra su definición; los desconocidos se rechazan. */
export function cleanCustom(
  groupId: string,
  input: Record<string, unknown> | undefined,
): Record<string, string | number> {
  const out: Record<string, string | number> = {}
  for (const [fid, raw] of Object.entries(input ?? {})) {
    const f = one(
      'SELECT type, options FROM member_fields WHERE id = ? AND group_id = ?',
      fid,
      groupId,
    )
    if (!f)
      throw createError({
        statusCode: 400,
        statusMessage: `Campo personalizado desconocido: ${fid}`,
      })
    if (raw === null || raw === '') continue
    const bad = () =>
      createError({ statusCode: 400, statusMessage: `Valor no válido para el campo ${fid}` })
    if (f.type === 'number') {
      if (typeof raw !== 'number' || !Number.isFinite(raw)) throw bad()
      out[fid] = raw
    } else {
      if (typeof raw !== 'string' || raw.length > 500) throw bad()
      if (f.type === 'date' && !isoDate(raw)) throw bad()
      if (f.type === 'select' && !(JSON.parse(f.options || '[]') as string[]).includes(raw))
        throw bad()
      out[fid] = raw
    }
  }
  return out
}

export function assertPlan(groupId: string, planId: string | null | undefined) {
  if (planId && !one('SELECT 1 FROM fee_plans WHERE id = ? AND group_id = ?', planId, groupId)) {
    throw createError({ statusCode: 400, statusMessage: 'Plan de cuota desconocido' })
  }
}

export function assertUnique(
  groupId: string,
  email?: string | null,
  nif?: string | null,
  exceptId?: string,
) {
  if (
    email &&
    one(
      'SELECT 1 FROM society_members WHERE group_id = ? AND lower(email) = lower(?) AND id IS NOT ?',
      groupId,
      email,
      exceptId ?? null,
    )
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Ya existe un socio con ese email' })
  }
  if (
    nif &&
    one(
      'SELECT 1 FROM society_members WHERE group_id = ? AND upper(nif) = upper(?) AND id IS NOT ?',
      groupId,
      nif,
      exceptId ?? null,
    )
  ) {
    throw createError({ statusCode: 409, statusMessage: 'Ya existe un socio con ese NIF' })
  }
}

export function createMandate(
  groupId: string,
  sid: string,
  iban: string,
  holder: string,
  signedAt: string,
  reference?: string,
) {
  const clean = normalizeIban(iban)
  if (!isValidIban(clean)) throw createError({ statusCode: 400, statusMessage: 'IBAN no válido' })
  run(
    `UPDATE sepa_mandates SET status = 'revoked' WHERE society_member_id = ? AND status = 'active'`,
    sid,
  )
  let ref = reference || `LEG-${sid.replace(/-/g, '').slice(0, 8).toUpperCase()}`
  while (one('SELECT 1 FROM sepa_mandates WHERE group_id = ? AND reference = ?', groupId, ref)) {
    if (reference)
      throw createError({ statusCode: 409, statusMessage: 'Esa referencia de mandato ya existe' })
    ref = `LEG-${uid().replace(/-/g, '').slice(0, 10).toUpperCase()}`
  }
  const id = uid()
  run(
    'INSERT INTO sepa_mandates (id, group_id, society_member_id, reference, iban, holder, signed_at) VALUES (?,?,?,?,?,?,?)',
    id,
    groupId,
    sid,
    ref,
    encryptField(clean, 'sepa_mandates.iban'),
    holder,
    signedAt,
  )
  logSociety(groupId, sid, 'mandato', `Mandato ${ref}`)
  return { id, reference: ref }
}
