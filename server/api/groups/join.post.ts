import { z } from 'zod'

export default defineEventHandler(async (event) => {
  const user = requireUser(event)
  requireParentalConsent(user)
  const { code, mainInstrumentId } = await parseBody(
    event,
    z.object({ code: z.string().min(4), mainInstrumentId: z.string().optional() }),
  )
  const g = one('SELECT id FROM groups WHERE invite_code = ?', code)
  if (!g) throw createError({ statusCode: 404, statusMessage: 'Código de invitación no válido' })
  const existing = one(
    'SELECT id, left_at FROM memberships WHERE group_id = ? AND user_id = ?',
    g.id,
    user.id,
  )
  if (existing) {
    // Al reincorporarse tras salir se pierden los privilegios anteriores; si ya era miembro no cambia nada.
    if (existing.left_at) {
      assertCanAddMember(g.id)
      run(
        `UPDATE memberships SET left_at = NULL, role = 'member', permissions = '[]' WHERE id = ?`,
        existing.id,
      )
    }
  } else {
    assertCanAddMember(g.id)
    run(
      `INSERT INTO memberships (id, group_id, user_id, display_name, role, main_instrument_id) VALUES (?,?,?,?, 'member', ?)`,
      uid(),
      g.id,
      user.id,
      user.name,
      mainInstrumentId ?? null,
    )
  }
  return { data: { groupId: g.id } }
})
