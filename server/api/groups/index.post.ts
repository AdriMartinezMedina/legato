const slugify = (s: string) =>
  s
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')

export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  requireVerifiedEmail(user)
  requireParentalConsent(user)
  const body = await parseBody(event, groupSchema)
  let referrer: { id: string } | undefined
  if (body.referralCode) {
    referrer = one('SELECT id FROM groups WHERE referral_code = ?', body.referralCode.toUpperCase())
    if (!referrer)
      throw createError({ statusCode: 400, statusMessage: 'Código de referido no válido' })
    if (
      one(
        `SELECT 1 FROM memberships WHERE group_id = ? AND user_id = ? AND role = 'admin' AND left_at IS NULL`,
        referrer.id,
        user.id,
      )
    ) {
      throw createError({
        statusCode: 400,
        statusMessage: 'No puedes usar el código de una formación que administras',
      })
    }
  }
  const id = uid()
  let username = slugify(body.displayName) || 'grupo'
  while (one('SELECT 1 FROM groups WHERE username = ?', username))
    username += Math.floor(Math.random() * 10)
  const inviteCode = uid().replace(/-/g, '').slice(0, 10)
  run(
    'INSERT INTO groups (id, display_name, username, music_style, locality, country, invite_code) VALUES (?,?,?,?,?,?,?)',
    id,
    body.displayName,
    username,
    body.musicStyle ?? null,
    body.locality ?? null,
    body.country ?? null,
    inviteCode,
  )
  run(
    `INSERT INTO memberships (id, group_id, user_id, display_name, role, permissions, main_instrument_id)
       VALUES (?,?,?,?, 'admin', '[]', ?)`,
    uid(),
    id,
    user.id,
    user.name,
    body.mainInstrumentId ?? null,
  )
  if (referrer)
    run(
      'INSERT INTO referrals (id, referrer_group_id, referred_group_id) VALUES (?,?,?)',
      uid(),
      referrer.id,
      id,
    )
  // Quien crea la agrupación acepta el contrato de encargado del tratamiento (/legal/dpa)
  recordConsent(event, user.id, 'dpa', { groupId: id })
  return { data: { id, username, inviteCode, referralCode: referralCodeFor(id) } }
})
