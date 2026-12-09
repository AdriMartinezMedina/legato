export default defineEventHandler((event): Api<PricingInfo> => {
  const q = getQuery(event)
  const members = q.members === undefined ? undefined : Number(q.members)
  if (members !== undefined && (!Number.isInteger(members) || members < 0 || members > 100000)) {
    throw createError({ statusCode: 400, statusMessage: 'El número de miembros no es válido' })
  }
  return {
    data: {
      freeLimit: FREE_LIMIT,
      trialDays: TRIAL_DAYS,
      currency: 'EUR',
      taxesIncluded: false,
      referralCents: REFERRAL_CENTS,
      tiers: TIERS.map((t) => ({ upTo: t.max, yearly: t.yearly, monthly: t.monthly })),
      quote: members === undefined ? undefined : quote(members),
    },
  }
})
