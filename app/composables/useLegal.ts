export interface LegalInfo {
  operator: {
    name: string | null
    nif: string | null
    address: string | null
    email: string | null
    dpoEmail: string | null
    registry: string | null
    hosting: string | null
    configured: boolean
  }
  version: string
  consentAge: number
  retention: {
    sessionDays: number
    notificationsDays: number
    emailLogDays: number
    pushLogDays: number
    auditDays: number
  }
  subprocessors: { name: string; purpose: string; location: string }[]
  payments: boolean
}

/** Datos de las páginas legales (titular, plazos y subencargados de esta instalación). */
export async function useLegal() {
  const { data } = await useFetch<{ data: LegalInfo }>('/api/legal', { key: 'legal' })
  return computed(() => data.value?.data ?? null)
}

export const LEGAL_DOCS = [
  { to: '/legal/aviso-legal', label: 'Aviso legal' },
  { to: '/legal/privacidad', label: 'Privacidad' },
  { to: '/legal/cookies', label: 'Cookies' },
  { to: '/legal/terminos', label: 'Términos de uso' },
  { to: '/legal/dpa', label: 'Encargo del tratamiento' },
]
