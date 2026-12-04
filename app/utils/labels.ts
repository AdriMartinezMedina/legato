// Textos y formatos de presentación compartidos por todas las páginas (solo interfaz: la API no cambia).

type Tone = 'neutral' | 'brand' | 'brass' | 'success' | 'danger'
export type StatusKind =
  | 'payment'
  | 'societyMember'
  | 'societyPayment'
  | 'batch'
  | 'inventory'
  | 'application'
  | 'plan'
  | 'docVisibility'

// Un único mapa de estados → etiqueta en español y tono de la insignia
const STATUS: Record<StatusKind, Record<string, [string, Tone]>> = {
  payment: {
    pending: ['Pendiente', 'brass'],
    paid: ['Pagado', 'success'],
    cancelled: ['Anulado', 'neutral'],
  },
  societyMember: {
    active: ['Activo', 'success'],
    pending: ['Pendiente', 'brass'],
    inactive: ['Baja', 'neutral'],
  },
  societyPayment: {
    pending: ['Pendiente', 'brass'],
    paid: ['Pagado', 'success'],
    failed: ['Fallido', 'danger'],
    cancelled: ['Anulado', 'neutral'],
    remitted: ['En remesa', 'brand'],
  },
  batch: {
    generated: ['Generada', 'brand'],
    settled: ['Cobrada', 'success'],
  },
  inventory: {
    available: ['Disponible', 'success'],
    assigned: ['Asignado', 'brand'],
    onHold: ['En espera', 'brass'],
    retired: ['Retirado', 'neutral'],
  },
  application: {
    new: ['Nueva', 'brand'],
    viewed: ['Vista', 'neutral'],
    selected: ['Seleccionada', 'success'],
    discarded: ['Descartada', 'neutral'],
  },
  plan: {
    free: ['Gratis', 'neutral'],
    trial: ['Prueba', 'brand'],
    active: ['Activo', 'success'],
    past_due: ['Pago pendiente', 'brass'],
    unpaid: ['Sin plan', 'danger'],
  },
  docVisibility: {
    admins: ['Solo administración', 'neutral'],
    board: ['Junta', 'brand'],
    members: ['Socios', 'success'],
  },
}
export function statusLabel(kind: StatusKind, value?: string | null): string {
  if (!value) return '—'
  return STATUS[kind][value]?.[0] ?? value
}
export function statusTone(kind: StatusKind, value?: string | null): Tone {
  return (value && STATUS[kind][value]?.[1]) || 'neutral'
}

export const EVENT_TYPE: Record<string, string> = {
  practice: 'Ensayo',
  performance: 'Actuación',
  other: 'Otro',
}
export const INTERVAL_UNIT: Record<string, string> = {
  year: 'año',
  quarter: 'trimestre',
  month: 'mes',
}
export const INTERVAL_LABEL: Record<string, string> = {
  year: 'Anual',
  quarter: 'Trimestral',
  month: 'Mensual',
}
export const ROLE_LABEL: Record<string, string> = {
  admin: 'Administración',
  member: 'Músico',
  guest: 'Invitado',
}

// Instrumentos: los id de la API no llevan tilde; aquí el nombre legible y su familia
const INSTRUMENTS: Record<string, [string, string]> = {
  flauta: ['Flauta', 'Madera'],
  oboe: ['Oboe', 'Madera'],
  clarinete: ['Clarinete', 'Madera'],
  saxofon: ['Saxofón', 'Madera'],
  fagot: ['Fagot', 'Madera'],
  trompeta: ['Trompeta', 'Metal'],
  trompa: ['Trompa', 'Metal'],
  trombon: ['Trombón', 'Metal'],
  bombardino: ['Bombardino', 'Metal'],
  tuba: ['Tuba', 'Metal'],
  percusion: ['Percusión', 'Percusión'],
  violin: ['Violín', 'Cuerda'],
  viola: ['Viola', 'Cuerda'],
  violonchelo: ['Violonchelo', 'Cuerda'],
  contrabajo: ['Contrabajo', 'Cuerda'],
  soprano: ['Soprano', 'Voz'],
  alto: ['Alto', 'Voz'],
  tenor: ['Tenor', 'Voz'],
  bajo: ['Bajo', 'Voz'],
  direccion: ['Dirección', 'Dirección'],
}
export const SECTION_ORDER = ['Madera', 'Metal', 'Percusión', 'Cuerda', 'Voz', 'Dirección']
// Colores por familia, fijos en claro y oscuro, siempre con texto blanco (contraste ≥ 5:1)
const SECTION_COLOR: Record<string, string> = {
  Madera: '#1f7a4a',
  Metal: '#8a5300',
  Percusión: '#4a31b5',
  Cuerda: '#8e2c55',
  Voz: '#1f5a85',
  Dirección: '#5f5a66',
}
export function instrumentLabel(id?: string | null): string {
  if (!id) return ''
  return INSTRUMENTS[id]?.[0] ?? id.charAt(0).toUpperCase() + id.slice(1)
}
export function instrumentSection(id?: string | null): string {
  return (id && INSTRUMENTS[id]?.[1]) || ''
}
export function sectionColor(instrumentId?: string | null): string {
  return SECTION_COLOR[instrumentSection(instrumentId)] ?? '#5f5a66'
}
export function initials(name?: string | null): string {
  const parts = String(name ?? '')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
  if (!parts.length) return '?'
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase()
}

// Fechas: las de eventos llegan en hora local («2026-12-25T19:00:00»); las de la BD («2026-12-04 10:00:00») en UTC
export function toDate(s?: string | null): Date {
  if (!s) return new Date(NaN)
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}/.test(s)) return new Date(s.replace(' ', 'T') + 'Z')
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return new Date(s + 'T00:00:00')
  return new Date(s)
}
const TZ = 'Europe/Madrid'
const f = (s: string | null | undefined, o: Intl.DateTimeFormatOptions) => {
  const d = toDate(s)
  return isNaN(+d) ? '—' : d.toLocaleString('es-ES', { timeZone: TZ, ...o })
}
// «vie, 25 dic · 19:00»
export const fmtDateTime = (s?: string | null) =>
  `${f(s, { weekday: 'short', day: 'numeric', month: 'short' })} · ${fmtTime(s)}`
export const fmtTime = (s?: string | null) => f(s, { hour: '2-digit', minute: '2-digit' })
// «25 dic 2026»
export const fmtDay = (s?: string | null) =>
  f(s, { day: 'numeric', month: 'short', year: 'numeric' })
// «viernes, 25 de diciembre de 2026»
export const fmtLongDay = (s?: string | null) =>
  f(s, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })
export const fmtMonthYear = (s?: string | null) => f(s, { month: 'long', year: 'numeric' })
export function dateParts(s?: string | null) {
  return {
    month: f(s, { month: 'short' }).replace('.', ''),
    day: f(s, { day: 'numeric' }),
    weekday: f(s, { weekday: 'short' }).replace('.', ''),
  }
}
// «hace 5 min», «hoy 10:30», «ayer», «3 dic»
export function fmtRelative(s?: string | null): string {
  const d = toDate(s)
  if (isNaN(+d)) return '—'
  const mins = Math.round((Date.now() - +d) / 60000)
  if (mins < 1) return 'ahora'
  if (mins < 60) return `hace ${mins} min`
  if (mins < 60 * 24 && new Date().getDate() === d.getDate()) return `hoy ${fmtTime(s)}`
  if (mins < 60 * 48) return 'ayer'
  return f(s, { day: 'numeric', month: 'short' })
}

export const eur = (cents: number) =>
  (Number(cents || 0) / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
export const money = (amount: number, currency = 'EUR') =>
  Number(amount || 0).toLocaleString('es-ES', { style: 'currency', currency })
