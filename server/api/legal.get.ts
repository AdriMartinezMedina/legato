/** Datos públicos para las páginas legales: titular, versión, plazos y subencargados. */
export default defineEventHandler(() => ({
  data: {
    operator: legalOperator(),
    version: LEGAL_VERSION,
    consentAge: CONSENT_AGE,
    retention: {
      ...RETENTION,
      auditDays: Math.max(1, Number(process.env.LEGATO_AUDIT_DAYS) || 730),
    },
    subprocessors: subprocessors(),
    payments: !!process.env.STRIPE_SECRET_KEY,
  },
}))
