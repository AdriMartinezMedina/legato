export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const s = one('SELECT * FROM society_settings WHERE group_id = ?', m.group_id)
  return {
    data: {
      creditorName: s?.creditor_name ?? null,
      creditorIban: s?.creditor_iban ?? null,
      creditorId: s?.creditor_id ?? null,
      publicSignup: !!s?.public_signup,
      welcome: s?.welcome ?? null,
    },
  }
})
