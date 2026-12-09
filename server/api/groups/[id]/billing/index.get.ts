export default defineEventHandler((event): Api<BillingInfo> => {
  const m = requireOwner(event)
  const state = billingState(m.group_id)
  const refs = all('SELECT status FROM referrals WHERE referrer_group_id = ?', m.group_id)
  return {
    data: {
      ...state,
      quote: quote(state.members),
      referral: {
        code: referralCodeFor(m.group_id),
        invited: refs.length,
        rewarded: refs.filter((r) => r.status === 'rewarded').length,
        creditCents: availableCredit(m.group_id),
      },
    },
  }
})
