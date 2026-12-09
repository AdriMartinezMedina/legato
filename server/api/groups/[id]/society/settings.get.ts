export default defineEventHandler((event): Api<SocietySettings> => {
  const m = requirePermission(event, 'Society')
  const s = one('SELECT * FROM society_settings WHERE group_id = ?', m.group_id)
  return {
    data: {
      creditorName: s?.creditor_name ?? null,
      creditorIban: decryptField(s?.creditor_iban, 'society_settings.creditor_iban'),
      creditorId: s?.creditor_id ?? null,
      publicSignup: !!s?.public_signup,
      welcome: s?.welcome ?? null,
    },
  }
})
