import { z } from 'zod'

const schema = z.object({
  creditorName: z.string().trim().min(2).max(70).optional(),
  creditorIban: z.string().trim().refine(isValidIban, 'IBAN no válido').optional(),
  creditorId: z
    .string()
    .trim()
    .regex(/^[A-Za-z0-9]{5,35}$/, 'Identificador de acreedor no válido')
    .optional(),
  publicSignup: z.boolean().optional(),
  welcome: z.string().trim().max(1000).optional(),
})

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Society')
  const b = await parseBody(event, schema)
  run('INSERT OR IGNORE INTO society_settings (group_id) VALUES (?)', m.group_id)
  const cur = one('SELECT * FROM society_settings WHERE group_id = ?', m.group_id)!
  const next = {
    creditor_name: b.creditorName ?? cur.creditor_name,
    creditor_iban: b.creditorIban
      ? encryptField(normalizeIban(b.creditorIban), 'society_settings.creditor_iban')
      : cur.creditor_iban,
    creditor_id: b.creditorId ?? cur.creditor_id,
    public_signup: b.publicSignup === undefined ? cur.public_signup : Number(b.publicSignup),
    welcome: b.welcome ?? cur.welcome,
  }
  run(
    'UPDATE society_settings SET creditor_name = ?, creditor_iban = ?, creditor_id = ?, public_signup = ?, welcome = ? WHERE group_id = ?',
    next.creditor_name,
    next.creditor_iban,
    next.creditor_id,
    next.public_signup,
    next.welcome,
    m.group_id,
  )
  audit(event, {
    groupId: m.group_id,
    area: 'society',
    action: 'society.settings.update',
    entity: 'society_settings',
    summary: b.creditorIban
      ? 'Ajustes de la sociedad actualizados (IBAN del acreedor cambiado)'
      : 'Ajustes de la sociedad actualizados',
    before: pick(cur, ['creditor_name', 'creditor_id', 'public_signup', 'welcome']),
    after: pick(next, ['creditor_name', 'creditor_id', 'public_signup', 'welcome']),
  })
  return { data: { ok: true } }
})
