// Portal del socio: solo los socios vinculados a la cuenta del usuario.
export default defineEventHandler((event): Api<MySociety[]> => {
  const user = requireUser(event)
  const rows = all(`${SOCIO_SELECT} WHERE sm.user_id = ?`, user.id)
  return {
    data: rows.map((r) => {
      const access = documentAccess(r.group_id, user.id)
      const group = one('SELECT display_name FROM groups WHERE id = ?', r.group_id)
      return {
        ...serializeSocio(r),
        custom: undefined,
        groupId: r.group_id,
        groupName: group?.display_name,
        plan: r.fee_plan_id
          ? (one(
              'SELECT name, amount_cents AS amountCents, interval FROM fee_plans WHERE id = ?',
              r.fee_plan_id,
            ) ?? null)
          : null,
        payments: all(
          'SELECT id, period, concept, amount_cents AS amountCents, method, status, due_date AS dueDate, paid_at AS paidAt FROM society_payments WHERE society_member_id = ? ORDER BY due_date DESC LIMIT 100',
          r.id,
        ),
        board: all(
          'SELECT name, role, since FROM board_members WHERE group_id = ? ORDER BY created_at',
          r.group_id,
        ),
        documents:
          r.status === 'active'
            ? all(
                'SELECT id, title, kind, visibility, filename, size, created_at AS createdAt FROM society_documents WHERE group_id = ? ORDER BY created_at DESC',
                r.group_id,
              ).filter((d) => canSeeDoc(access, d.visibility))
            : [],
        mailings: all(
          `SELECT m.id, m.subject, m.body, m.created_at AS createdAt FROM society_mailings m JOIN society_mailing_recipients x ON x.mailing_id = m.id
        WHERE x.society_member_id = ? ORDER BY m.created_at DESC LIMIT 50`,
          r.id,
        ),
      }
    }),
  }
})
