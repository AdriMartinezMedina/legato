/**
 * Contrato de la API interna entre el servidor y la app. Los handlers GET declaran con estos tipos lo
 * que devuelven y las páginas los usan al pedirlo: si uno cambia, `npm run typecheck` señala al otro.
 * Nuxt los importa solo en `app/` y en `server/` (carpeta `shared/types`).
 */

/** Respuesta estándar: `{ data }`, a veces con campos extra (p. ej. `unread`). */
export type Api<T, Extra = object> = { data: T } & Extra

export type Role = 'admin' | 'member' | 'guest'
export type Permission =
  | 'Owner'
  | 'Events'
  | 'Members'
  | 'Repertoire'
  | 'Payments'
  | 'Communications'
  | 'Inventory'
  | 'Offers'
  | 'Society'
export type Forecast = 'confirmed' | 'declined' | null
export type EventType = 'practice' | 'performance' | 'other'

// ---------- Cuenta ----------

export interface SessionUser {
  id: string
  email: string
  name: string
  emailVerified?: boolean
  parentalConsentPending?: boolean
}

export interface NotifyCategoryInfo {
  key: string
  label: string
  description: string
}
export type NotifyChannels = Record<string, { app: boolean; email: boolean; push: boolean }>

export interface AccountPreferences {
  notifyEmail: boolean
  notifyPush: boolean
  channels: NotifyChannels
  categories: NotifyCategoryInfo[]
  pushDevices: number
  icalToken: string | null
}

export interface ApiKeyInfo {
  id: string
  name: string
  prefix: string
  scope: string
  createdAt: string
  lastUsedAt: string | null
}

export interface OAuthGrant {
  clientId: string
  name: string
  scope: string
  since: string
  lastIssued: string
}

/** Qué pasaría al borrar la cuenta (RGPD). */
export interface DeletionPlan {
  /** Agrupaciones que impiden el borrado hasta que se resuelva el motivo. */
  blockers: { groupId: string; name: string; reason: string }[]
  /** Agrupaciones en las que solo queda esta persona: se borran con la cuenta. */
  groupsToDelete: { groupId: string; name: string; hasSociety: boolean }[]
}

export interface AppNotification {
  id: string
  groupId: string | null
  type: string
  title: string
  body: string | null
  link: string | null
  createdAt: string
  readAt: string | null
}

export interface Instrument {
  id: string
  section: string
}

// ---------- Agrupaciones ----------

export interface GroupListItem {
  id: string
  displayName: string
  username: string
  musicStyle: string | null
  locality: string | null
  role: Role
  joinedAt: string
  memberCount: number
}

export interface Season {
  id: string
  title: string
  startAt: string
  endAt: string
}

export interface GroupDetail {
  id: string
  displayName: string
  username: string
  musicStyle: string | null
  locality: string | null
  country: string | null
  /** Solo para administradores. */
  inviteCode?: string
  seasons: Season[]
  membership: { id: string; role: Role; permissions: Permission[] }
}

export interface GroupMember {
  id: string
  displayName: string
  role: Role
  registered: boolean
  mainInstrumentId: string | null
  joinedAt: string
  leftAt: string | null
  /** Solo para administradores. */
  permissions?: Permission[]
}

export interface OnboardingInfo {
  steps: { key: string; done: boolean; optional?: boolean }[]
  completed: number
  total: number
}

// ---------- Eventos ----------

export interface EventListItem {
  id: string
  type: EventType
  title: string
  description: string | null
  startsAt: string
  endsAt: string | null
  timezone: string
  locality: string | null
  online: boolean
  seriesId: string | null
  cancelledAt: string | null
  myForecast: Forecast
  invited: boolean
  questionCount: number
  confirmed: number
  declined: number
  pending: number
}

export interface EventQuestion {
  id: string
  block: string
  title: string
  options: string[]
  allowNotes: boolean
  multiselect: boolean
}

export interface EventAnswer {
  questionId: string
  /** Opciones elegidas (su texto) o la respuesta libre. */
  answers: string[]
  note: string | null
}

export interface EventPlayer {
  id: string
  displayName: string
  mainInstrumentId: string | null
  forecast: Forecast
  declineReason: string | null
  declineNote: string | null
  attended: boolean | null
  attendedAt: string | null
  attendedVia: string | null
  /** Solo para administradores. */
  remarks?: string | null
  /** Para administradores y para el propio músico. */
  answers?: EventAnswer[]
}

export interface EventDetail {
  id: string
  type: EventType
  title: string
  description: string | null
  startsAt: string
  endsAt: string | null
  timezone: string
  locality: string | null
  online: boolean
  videoURL: string | null
  maxAttendance: number | null
  seriesId: string | null
  lat: number | null
  lng: number | null
  createdAt: string
  updatedAt: string
  cancelledAt: string | null
  questions: EventQuestion[]
  players: EventPlayer[]
}

export type StageKind = 'auditorium' | 'parade'
export interface StagePosition {
  membershipId: string
  x: number
  y: number
}

export interface StageLayout {
  id: string
  name: string
  kind: StageKind
  positions: StagePosition[]
  createdAt: string
}

/** Respuesta de los POST que crean algo y solo devuelven su id. */
export interface Created {
  id: string
}

// ---------- Repertorio, comunicación, inventario, vacantes ----------

export interface Piece {
  id: string
  title: string
  composer: string | null
  tags: string[]
  createdAt: string
}

export interface ScoreFile {
  id: string
  instrumentId: string | null
  filename: string
  size: number
  createdAt: string
  classificationSource: string | null
  classificationConfidence: number | null
}

export interface ScoreUpload {
  id: string
  instrumentId: string | null
  filename: string
  size: number
  classification: { confidence: number } | null
}

export interface Communication {
  id: string
  format: 'post' | 'survey'
  title: string
  body: string | null
  options: string[]
  anonymous: boolean
  closesAt: string | null
  createdAt: string
  // Solo en encuestas
  closed?: boolean
  myVote?: number | null
  counts?: number[]
  voters?: { name: string; idx: number }[]
}

export interface InventoryItem {
  id: string
  category: string
  name: string
  serial: string | null
  status: string
  notes: string | null
  assignedTo: string | null
  assignedName: string | null
}

export interface GroupOffer {
  id: string
  title: string
  description: string | null
  instrumentId: string | null
  eventId: string | null
  status: string
  deadlineAt: string | null
  applications: number
}

export interface PublicOffer {
  id: string
  title: string
  description: string | null
  instrumentId: string | null
  deadlineAt: string | null
  groupName: string
  locality: string | null
}

export interface OfferApplication {
  id: string
  name: string
  email: string
  message: string | null
  status: string
  createdAt: string
}

// ---------- Pagos y estadísticas ----------

export interface Payment {
  id: string
  type: 'income' | 'expense'
  status: 'pending' | 'paid' | 'cancelled'
  concept: string
  amount: number
  currency: string
  method: string | null
  memberId: string | null
  memberName: string | null
  eventId: string | null
  note: string | null
  paidAt: string | null
  createdAt: string
}

export interface PaymentTotals {
  income: { paid: number; pending: number }
  expense: { paid: number; pending: number }
  balance: number
}
export type PaymentSummary = Record<string, PaymentTotals>

export interface AttendanceCounts {
  invited: number
  confirmed: number
  declined: number
  pending: number
  attended: number
  absent: number
  attendanceRate: number
}

export interface AttendanceStats {
  overall: AttendanceCounts
  declineReasons: { reason: string; count: number }[]
  members: (AttendanceCounts & {
    id: string
    displayName: string
    mainInstrumentId: string | null
    forecastRate: number
  })[]
}

export interface AuditEntryView {
  id: string
  area: 'payments' | 'society' | 'members' | 'deletions'
  action: string
  entity: string
  entityId: string | null
  summary: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  actorId: string | null
  actorName: string | null
  actorEmail: string | null
  via: 'app' | 'api'
  ip: string | null
  createdAt: string
}

// ---------- Facturación ----------

export interface PriceQuote {
  members: number
  free: boolean
  custom: boolean
  tierMax: number | null
  yearly: number | null
  monthly: number | null
  monthlyEquivalent: number | null
}

export type BillingPlan = 'free' | 'active' | 'trial' | 'past_due' | 'unpaid'

export interface BillingInfo {
  members: number
  needsPlan: boolean
  covered: boolean
  plan: BillingPlan
  tierMax: number | null
  interval: string | null
  trialEndsAt: string | null
  currentPeriodEnd: string | null
  hasCustomer: boolean
  quote: PriceQuote
  referral: { code: string; invited: number; rewarded: number; creditCents: number }
}

export interface PricingInfo {
  freeLimit: number
  trialDays: number
  currency: string
  taxesIncluded: boolean
  referralCents: number
  tiers: { upTo: number; yearly: number; monthly: number }[]
  quote?: PriceQuote
}

// ---------- Sociedad ----------

export type SocioStatus = 'pending' | 'active' | 'inactive'

export interface Socio {
  id: string
  fullName: string
  email: string | null
  emailOptOut: boolean
  phone: string | null
  nif: string | null
  address: string | null
  status: SocioStatus
  feePlanId: string | null
  feePlanName: string | null
  membershipId: string | null
  userId: string | null
  custom: Record<string, unknown>
  joinedAt: string | null
  leftAt: string | null
  createdAt: string
  upToDate: boolean
  /** IBAN enmascarado; null si no se pudo descifrar (clave de cifrado incorrecta). */
  mandate: { reference: string; iban: string | null; sequence: string; signedAt: string } | null
}

export interface SocioPayment {
  id: string
  period: string | null
  concept: string
  amountCents: number
  method: string
  status: string
  dueDate: string
  paidAt: string | null
}

export interface SocioDetail extends Socio {
  history: { action: string; detail: string | null; createdAt: string }[]
  payments: SocioPayment[]
}

export interface FeePlan {
  id: string
  name: string
  amountCents: number
  interval: 'year' | 'quarter' | 'month'
  active: boolean
  members: number
}

export interface SocietyPayment extends SocioPayment {
  memberId: string
  memberName: string
  batchId: string | null
}

export interface SepaBatch {
  id: string
  msgId: string
  collectionDate: string
  totalCents: number
  count: number
  status: string
  createdAt: string
}

export interface BoardMember {
  id: string
  memberId: string | null
  name: string
  role: string
  since: string | null
}

export interface SocietyDocument {
  id: string
  title: string
  kind: string
  visibility: string
  filename: string
  size: number
  createdAt: string
}

export interface SocietySettings {
  creditorName: string | null
  creditorIban: string | null
  creditorId: string | null
  publicSignup: boolean
  welcome: string | null
}

export interface MemberField {
  id: string
  label: string
  type: 'text' | 'number' | 'date' | 'select'
  options: string[] | null
  position: number
}

export interface SocietyMailing {
  id: string
  subject: string
  body: string
  recipients: number
  createdAt: string
}

/** Portal del socio (`/api/me/societies`). */
export interface MySociety extends Omit<Socio, 'custom'> {
  groupId: string
  groupName: string
  plan: { name: string; amountCents: number; interval: string } | null
  payments: SocioPayment[]
  board: { name: string; role: string; since: string | null }[]
  documents: SocietyDocument[]
  mailings: { id: string; subject: string; body: string; createdAt: string }[]
}

export interface PublicSociety {
  name: string
  locality: string | null
  welcome: string | null
  plans: { id: string; name: string; amountCents: number; interval: string }[]
}
