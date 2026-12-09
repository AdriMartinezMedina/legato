import { z } from 'zod'

const norm = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
const ALIAS: Record<string, string> = {
  nombre: 'name',
  name: 'name',
  email: 'email',
  correo: 'email',
  telefono: 'phone',
  phone: 'phone',
  nif: 'nif',
  dni: 'nif',
  direccion: 'address',
  address: 'address',
  plan: 'plan',
  cuota: 'plan',
  iban: 'iban',
  alta: 'joined',
}

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const dryRun = getQuery(event).dryRun === 'true'
  const { csv } = await parseBody(event, z.object({ csv: z.string().min(1).max(2_000_000) }))
  const rows = parseCsv(csv).filter((r) => r.some((c) => c.trim()))
  if (rows.length < 2)
    throw createError({
      statusCode: 400,
      statusMessage: 'El CSV necesita cabecera y al menos una fila',
    })
  if (rows.length - 1 > 2000)
    throw createError({ statusCode: 400, statusMessage: 'Máximo 2000 filas por importación' })
  const cols = rows[0]!.map((h) => ALIAS[norm(h)] ?? null)
  if (!cols.includes('name') || !cols.includes('email'))
    throw createError({ statusCode: 400, statusMessage: 'Faltan las columnas nombre y email' })

  const plans = new Map(
    all('SELECT id, name FROM fee_plans WHERE group_id = ?', m.group_id).map((p) => [
      norm(p.name),
      p.id as string,
    ]),
  )
  const seenEmail = new Set<string>(),
    seenNif = new Set<string>()
  const errors: { row: number; error: string }[] = []
  const valid: any[] = []
  rows.slice(1).forEach((r, i) => {
    const n = i + 2
    const get = (k: string) => (r[cols.indexOf(k)] ?? '').trim()
    const rec = {
      name: get('name'),
      email: get('email').toLowerCase(),
      phone: get('phone'),
      nif: get('nif'),
      address: get('address'),
      plan: get('plan'),
      iban: get('iban'),
      joined: get('joined'),
    }
    const fail = (error: string) => errors.push({ row: n, error })
    if (rec.name.length < 2 || rec.name.length > 120) return fail('Nombre no válido')
    if (!z.string().email().safeParse(rec.email).success) return fail('Email no válido')
    if (
      seenEmail.has(rec.email) ||
      one(
        'SELECT 1 FROM society_members WHERE group_id = ? AND lower(email) = ?',
        m.group_id,
        rec.email,
      )
    )
      return fail('Email duplicado')
    if (
      rec.nif &&
      (seenNif.has(rec.nif.toUpperCase()) ||
        one(
          'SELECT 1 FROM society_members WHERE group_id = ? AND upper(nif) = upper(?)',
          m.group_id,
          rec.nif,
        ))
    )
      return fail('NIF duplicado')
    let planId: string | null = null
    if (rec.plan) {
      planId = plans.get(norm(rec.plan)) ?? null
      if (!planId) return fail(`Plan desconocido: ${rec.plan}`)
    }
    if (rec.iban && !isValidIban(rec.iban)) return fail('IBAN no válido')
    if (rec.joined && !isoDate(rec.joined)) return fail('Fecha de alta no válida (AAAA-MM-DD)')
    seenEmail.add(rec.email)
    if (rec.nif) seenNif.add(rec.nif.toUpperCase())
    valid.push({ ...rec, planId })
  })

  if (!dryRun && !errors.length) {
    for (const v of valid) {
      const id = uid()
      run(
        `INSERT INTO society_members (id, group_id, full_name, email, phone, nif, address, status, fee_plan_id, joined_at) VALUES (?,?,?,?,?,?,?, 'active', ?, ?)`,
        id,
        m.group_id,
        v.name,
        v.email,
        v.phone || null,
        v.nif || null,
        v.address || null,
        v.planId,
        v.joined || today(),
      )
      logSociety(m.group_id, id, 'alta', 'Importación CSV')
      if (v.iban) createMandate(m.group_id, id, v.iban, v.name, v.joined || today())
    }
  }
  if (!dryRun && !errors.length && valid.length)
    audit(event, {
      groupId: m.group_id,
      area: 'society',
      action: 'society.import',
      entity: 'society_member',
      summary: `Importación CSV: ${valid.length} socios dados de alta`,
    })
  return {
    data: {
      dryRun,
      total: rows.length - 1,
      valid: valid.length,
      imported: !dryRun && !errors.length ? valid.length : 0,
      errors,
    },
  }
})
