import { createHmac, timingSafeEqual } from 'node:crypto'

export const FREE_LIMIT = 20
export const TRIAL_DAYS = 30
export const REFERRAL_CENTS = 5000

// Tramos por nº de miembros. Anual = 10 meses ("2 meses gratis"). Precios en céntimos, sin impuestos.
export const TIERS = [
  { max: 40, yearly: 9900, monthly: 990 },
  { max: 80, yearly: 14900, monthly: 1490 },
  { max: 150, yearly: 24900, monthly: 2490 },
  { max: 300, yearly: 39900, monthly: 3990 },
] as const

export type Interval = 'year' | 'month'

export function tierFor(members: number) {
  if (members <= FREE_LIMIT) return null
  return TIERS.find((t) => members <= t.max) ?? null
}

export function quote(members: number) {
  const n = Math.max(0, Math.floor(members))
  if (n <= FREE_LIMIT)
    return {
      members: n,
      free: true,
      custom: false,
      tierMax: FREE_LIMIT,
      yearly: 0,
      monthly: 0,
      monthlyEquivalent: 0,
    }
  const t = tierFor(n)
  if (!t)
    return {
      members: n,
      free: false,
      custom: true,
      tierMax: null,
      yearly: null,
      monthly: null,
      monthlyEquivalent: null,
    }
  return {
    members: n,
    free: false,
    custom: false,
    tierMax: t.max,
    yearly: t.yearly,
    monthly: t.monthly,
    monthlyEquivalent: Math.round(t.yearly / 12),
  }
}

export const activeMembers = (groupId: string): number =>
  one('SELECT COUNT(*) AS n FROM memberships WHERE group_id = ? AND left_at IS NULL', groupId)?.n ??
  0

const ts = (s?: string | null) =>
  s ? Date.parse(s.includes('T') ? s : s.replace(' ', 'T') + 'Z') : 0

export function billingState(groupId: string, now = Date.now(), extra = 0) {
  const members = activeMembers(groupId) + extra
  const sub = one('SELECT * FROM subscriptions WHERE group_id = ?', groupId)
  const paidUntil = ts(sub?.current_period_end)
  const subscribed =
    !!sub && ['active', 'trialing'].includes(sub.status) && (!paidUntil || paidUntil > now)
  const trialEnds = ts(sub?.trial_ends_at)
  const inTrial = !subscribed && trialEnds > now
  const needsPlan = members > FREE_LIMIT
  const covered =
    !needsPlan || inTrial || (subscribed && (sub.tier_max == null || members <= sub.tier_max))
  const plan: BillingPlan =
    !needsPlan && !subscribed
      ? 'free'
      : subscribed
        ? 'active'
        : inTrial
          ? 'trial'
          : sub?.status === 'past_due'
            ? 'past_due'
            : 'unpaid'
  return {
    members,
    needsPlan,
    covered,
    plan,
    tierMax: sub?.tier_max ?? null,
    interval: sub?.interval ?? null,
    trialEndsAt: sub?.trial_ends_at ?? null,
    currentPeriodEnd: sub?.current_period_end ?? null,
    hasCustomer: !!sub?.stripe_customer,
  }
}

// Se llama antes de incorporar a un miembro; la prueba arranca al superar el límite gratuito.
export function assertCanAddMember(groupId: string) {
  const members = activeMembers(groupId)
  if (members + 1 <= FREE_LIMIT) return
  if (!one('SELECT 1 FROM subscriptions WHERE group_id = ?', groupId)) {
    run(
      `INSERT INTO subscriptions (group_id, status, trial_ends_at) VALUES (?, 'trial', datetime('now', ?))`,
      groupId,
      `+${TRIAL_DAYS} days`,
    )
  }
  const st = billingState(groupId, Date.now(), 1)
  const sub = one('SELECT tier_max FROM subscriptions WHERE group_id = ?', groupId)
  if (st.covered) return
  throw createError({
    statusCode: 402,
    statusMessage:
      st.plan === 'active'
        ? `El plan actual cubre hasta ${sub?.tier_max} miembros; amplíalo para añadir más`
        : `Superado el límite gratuito de ${FREE_LIMIT} miembros: se necesita un plan de pago`,
  })
}

export const newReferralCode = () => uid().replace(/-/g, '').slice(0, 8).toUpperCase()

export function referralCodeFor(groupId: string): string {
  const g = one('SELECT referral_code AS c FROM groups WHERE id = ?', groupId)
  if (g?.c) return g.c
  let code = newReferralCode()
  while (one('SELECT 1 FROM groups WHERE referral_code = ?', code)) code = newReferralCode()
  run('UPDATE groups SET referral_code = ? WHERE id = ?', code, groupId)
  return code
}

export const availableCredit = (groupId: string): number =>
  one(
    'SELECT COALESCE(SUM(cents),0) AS n FROM billing_credits WHERE group_id = ? AND used_at IS NULL',
    groupId,
  )?.n ?? 0

// Consume créditos enteros (FIFO) sin superar `cents`; devuelve lo consumido.
export function consumeCredit(groupId: string, cents: number): number {
  let used = 0
  for (const c of all(
    'SELECT id, cents FROM billing_credits WHERE group_id = ? AND used_at IS NULL ORDER BY created_at, id',
    groupId,
  )) {
    if (used + c.cents > cents) break
    run(`UPDATE billing_credits SET used_at = datetime('now') WHERE id = ?`, c.id)
    used += c.cents
  }
  return used
}

// Al primer pago de la formación referida, ambas formaciones reciben el crédito.
export function rewardReferral(referredGroupId: string) {
  const r = one(
    `SELECT * FROM referrals WHERE referred_group_id = ? AND status = 'pending'`,
    referredGroupId,
  )
  if (!r) return false
  run(`UPDATE referrals SET status = 'rewarded', rewarded_at = datetime('now') WHERE id = ?`, r.id)
  for (const gid of [r.referrer_group_id, r.referred_group_id]) {
    run(
      'INSERT INTO billing_credits (id, group_id, cents, reason, referral_id) VALUES (?,?,?,?,?)',
      uid(),
      gid,
      REFERRAL_CENTS,
      'referral',
      r.id,
    )
  }
  return true
}

export function verifyStripeSignature(
  payload: string,
  header: string | undefined,
  secret: string,
  now = Date.now(),
  toleranceSec = 300,
) {
  if (!header || !secret) return false
  const parts = Object.fromEntries(
    header.split(',').map((p) => p.trim().split('=') as [string, string]),
  )
  const t = Number(parts.t)
  if (!t || Math.abs(now / 1000 - t) > toleranceSec) return false
  const expected = createHmac('sha256', secret).update(`${t}.${payload}`).digest()
  const sigs = header
    .split(',')
    .map((p) => p.trim())
    .filter((p) => p.startsWith('v1='))
    .map((p) => p.slice(3))
  return sigs.some((s) => {
    const b = Buffer.from(s, 'hex')
    return b.length === expected.length && timingSafeEqual(b, expected)
  })
}

export async function stripe(path: string, params: Record<string, string>) {
  const key = process.env.STRIPE_SECRET_KEY
  if (!key)
    throw createError({ statusCode: 503, statusMessage: 'La facturación no está configurada' })
  const res = await fetch(`${process.env.STRIPE_API_BASE || 'https://api.stripe.com'}/v1/${path}`, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${key}`,
      'content-type': 'application/x-www-form-urlencoded',
    },
    body: new URLSearchParams(params),
  })
  const json: any = await res.json().catch(() => ({}))
  if (!res.ok)
    throw createError({
      statusCode: 502,
      statusMessage: 'El proveedor de pagos rechazó la petición',
    })
  return json
}
