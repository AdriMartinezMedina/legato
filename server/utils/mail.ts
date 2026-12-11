import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'

/**
 * Email saliente: cola en `email_outbox`, plantilla HTML + texto plano y transporte configurable
 * (`LEGATO_MAIL_TRANSPORT` = smtp | resend | postmark | webhook | log).
 *
 * - `transactional`: acciones de la cuenta (recuperar contraseña, verificar email). Sin baja.
 * - `notification`: avisos de la agrupación a usuarios. Baja = desactivar avisos por email.
 * - `society`: comunicados de la sociedad a sus socios. Baja = no recibir más comunicados.
 */
export type EmailKind = 'transactional' | 'notification' | 'society'

export interface EmailInput {
  to: string
  subject: string
  /** Cuerpo en texto plano; los párrafos se separan con una línea en blanco. */
  text: string
  kind?: EmailKind
  action?: { label: string; url: string }
  /** Nombre visible del remitente ("Banda de Llíria vía Legato"). */
  senderName?: string
  /** A quién da de baja el enlace del pie: `user:<id>` o `society:<id>`. */
  unsubscribe?: string
}

export function enqueueEmail(m: EmailInput) {
  run(
    `INSERT INTO email_outbox (id, to_email, subject, body, kind, action_url, action_label, sender_name, unsubscribe)
     VALUES (?,?,?,?,?,?,?,?,?)`,
    uid(),
    m.to,
    m.subject,
    m.text,
    m.kind ?? 'transactional',
    m.action?.url ?? null,
    m.action?.label ?? null,
    m.senderName ?? null,
    m.unsubscribe ?? null,
  )
}

// ---------- Secreto del servidor y enlaces de baja ----------

let secretCache: string | null = null
/** `LEGATO_SECRET` o, si no existe, uno aleatorio generado una vez y guardado en la BD. */
export function appSecret() {
  if (secretCache) return secretCache
  if (process.env.LEGATO_SECRET) return (secretCache = process.env.LEGATO_SECRET)
  run(
    'INSERT OR IGNORE INTO app_config (key, value) VALUES (?, ?)',
    'secret',
    randomBytes(32).toString('hex'),
  )
  return (secretCache = one<{ value: string }>(
    'SELECT value FROM app_config WHERE key = ?',
    'secret',
  )!.value)
}

const sign = (target: string) =>
  createHmac('sha256', appSecret()).update(`unsubscribe:${target}`).digest('base64url')

export const unsubscribeToken = (target: string) => `${target}.${sign(target)}`

/**
 * Devuelve el destinatario si la firma es válida: `user:<id>` (todos los avisos por email),
 * `user:<id>:<categoría>` (solo esa categoría) o `society:<id>`.
 */
export function verifyUnsubscribeToken(token: string): string | null {
  const i = token.lastIndexOf('.')
  if (i < 1) return null
  const target = token.slice(0, i)
  if (!/^(user:[\w-]{1,64}(:[a-z]{1,20})?|society:[\w-]{1,64})$/.test(target)) return null
  const a = Buffer.from(token.slice(i + 1))
  const b = Buffer.from(sign(target))
  return a.length === b.length && timingSafeEqual(a, b) ? target : null
}

/** Aplica la baja. Devuelve qué se ha desactivado, o null si el destinatario ya no existe. */
export function applyUnsubscribe(target: string) {
  const [type, id, cat] = target.split(':') as ['user' | 'society', string, string?]
  if (type === 'user') {
    if (cat) {
      if (!isNotifyCategory(cat) || !setNotifyPref(id, { [cat]: { email: false } })) return null
      return { kind: 'notification' as const, category: NOTIFY_CATEGORIES[cat].label }
    }
    const changed = run('UPDATE users SET notify_email = 0 WHERE id = ?', id).changes
    return changed ? { kind: 'notification' as const } : null
  }
  const row = one<{ name: string }>(
    `SELECT g.display_name AS name FROM society_members s JOIN groups g ON g.id = s.group_id WHERE s.id = ?`,
    id,
  )
  if (!row) return null
  run('UPDATE society_members SET email_opt_out = 1 WHERE id = ?', id)
  return { kind: 'society' as const, group: row.name }
}

// ---------- Plantilla ----------

const BRAND = '#5b3fd1'
const esc = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  )
const linkify = (html: string) =>
  html.replace(
    /https?:\/\/[^\s<]+[^\s<.,;:!?)]/g,
    (u) => `<a href="${u}" style="color:${BRAND};word-break:break-all">${u}</a>`,
  )

interface Rendered {
  subject: string
  text: string
  html: string
  headers: Record<string, string>
}

export function renderEmail(row: {
  subject: string
  body: string
  kind: EmailKind
  action_url?: string | null
  action_label?: string | null
  sender_name?: string | null
  unsubscribe?: string | null
}): Rendered {
  const base = baseUrl()
  const token = row.unsubscribe ? encodeURIComponent(unsubscribeToken(row.unsubscribe)) : null
  const pageUrl = token ? `${base}/unsubscribe?t=${token}` : null
  const footer =
    row.kind === 'society'
      ? `Recibes este comunicado como socio o socia de ${row.sender_name ?? 'tu sociedad musical'}.`
      : row.kind === 'notification'
        ? 'Recibes este email porque tienes activados los avisos por email en Legato.'
        : 'Has recibido este email por una acción en tu cuenta de Legato.'

  const text = [
    row.body,
    row.action_url ? `${row.action_label ?? 'Abrir'}: ${row.action_url}` : '',
    '--',
    footer,
    pageUrl ? `Darte de baja: ${pageUrl}` : '',
    row.kind === 'notification' ? `Preferencias: ${base}/account` : '',
  ]
    .filter(Boolean)
    .join('\n\n')

  const paragraphs = row.body
    .split(/\n{2,}/)
    .map(
      (p) =>
        `<p style="margin:0 0 16px;font-size:16px;line-height:1.55">${linkify(esc(p)).replace(/\n/g, '<br>')}</p>`,
    )
    .join('')
  const button = row.action_url
    ? `<p style="margin:24px 0 8px"><a href="${esc(row.action_url)}" style="display:inline-block;background:${BRAND};color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:8px">${esc(row.action_label ?? 'Abrir')}</a></p>`
    : ''
  const links = [
    pageUrl ? `<a href="${pageUrl}" style="color:#6b6475">Darte de baja</a>` : '',
    row.kind === 'notification'
      ? `<a href="${base}/account" style="color:#6b6475">Preferencias</a>`
      : '',
  ]
    .filter(Boolean)
    .join(' · ')
  const preheader = esc(row.body.replace(/\s+/g, ' ').slice(0, 140))
  const heading = esc(row.sender_name ?? 'Legato')

  const html = `<!doctype html>
<html lang="es"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><title>${esc(row.subject)}</title></head>
<body style="margin:0;padding:0;background:#f4f1ea;color:#1f1b2d;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif">
<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preheader}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f1ea"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px">
<tr><td style="padding:0 4px 16px;font-size:20px;font-weight:700;color:${BRAND}">${heading}</td></tr>
<tr><td style="background:#ffffff;border-radius:12px;padding:32px 28px;border:1px solid #e6e0d4">
<h1 style="margin:0 0 20px;font-size:22px;line-height:1.3">${esc(row.subject)}</h1>
${paragraphs}${button}
</td></tr>
<tr><td style="padding:20px 4px;font-size:13px;line-height:1.5;color:#6b6475">${esc(footer)}${links ? `<br>${links}` : ''}<br>Enviado con Legato</td></tr>
</table></td></tr></table></body></html>`

  const headers: Record<string, string> = {}
  if (token) {
    headers['List-Unsubscribe'] = `<${base}/api/email/unsubscribe?t=${token}>`
    headers['List-Unsubscribe-Post'] = 'List-Unsubscribe=One-Click'
  }
  if (row.kind !== 'transactional') headers['Auto-Submitted'] = 'auto-generated'
  return { subject: row.subject, text, html, headers }
}

// ---------- Transporte ----------

const TRANSPORTS = ['smtp', 'resend', 'postmark', 'webhook', 'log'] as const
type Transport = (typeof TRANSPORTS)[number]

export function mailTransport(): Transport | null {
  const t = process.env.LEGATO_MAIL_TRANSPORT
  if (t) return (TRANSPORTS as readonly string[]).includes(t) ? (t as Transport) : null
  return process.env.LEGATO_MAIL_WEBHOOK ? 'webhook' : null
}

/** Remitente: dirección de LEGATO_MAIL_FROM y, si lo hay, nombre de la agrupación. */
export function fromHeader(senderName?: string | null) {
  const from = process.env.LEGATO_MAIL_FROM || 'Legato <no-reply@legato.local>'
  if (!senderName) return from
  const address = from.match(/<([^>]+)>/)?.[1] ?? from.trim()
  const name = senderName.replace(/["\\\r\n<>]/g, '').slice(0, 80)
  return `"${name} vía Legato" <${address}>`
}

/** Clave de Resend: LEGATO_RESEND_KEY o, si no, la que pone la integración de Vercel (RESEND_API_KEY). */
export const resendKey = () => process.env.LEGATO_RESEND_KEY || process.env.RESEND_API_KEY

const apiBase = (fallback: string) =>
  (process.env.LEGATO_MAIL_API_BASE || fallback).replace(/\/$/, '')

let smtp: { sendMail(m: object): Promise<unknown> } | null = null

async function deliver(
  transport: Transport,
  m: Rendered & { from: string; to: string; kind: EmailKind },
) {
  const timeout = AbortSignal.timeout(15_000)
  const check = async (res: Response) => {
    if (!res.ok) throw new Error(`HTTP ${res.status} ${(await res.text()).slice(0, 120)}`)
  }
  switch (transport) {
    case 'log':
      // Transporte de desarrollo: muestra el email tal cual, sin pasar por el log estructurado
      console.log(`[mail] ${m.to}: ${m.subject}`)
      return
    case 'webhook':
      return check(
        await fetch(process.env.LEGATO_MAIL_WEBHOOK!, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            from: m.from,
            to: m.to,
            subject: m.subject,
            text: m.text,
            html: m.html,
            headers: m.headers,
          }),
          signal: timeout,
        }),
      )
    case 'resend':
      return check(
        await fetch(`${apiBase('https://api.resend.com')}/emails`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            authorization: `Bearer ${resendKey()}`,
          },
          body: JSON.stringify({
            from: m.from,
            to: [m.to],
            subject: m.subject,
            html: m.html,
            text: m.text,
            headers: m.headers,
          }),
          signal: timeout,
        }),
      )
    case 'postmark':
      return check(
        await fetch(`${apiBase('https://api.postmarkapp.com')}/email`, {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            accept: 'application/json',
            'x-postmark-server-token': process.env.LEGATO_POSTMARK_TOKEN ?? '',
          },
          body: JSON.stringify({
            From: m.from,
            To: m.to,
            Subject: m.subject,
            HtmlBody: m.html,
            TextBody: m.text,
            Headers: Object.entries(m.headers).map(([Name, Value]) => ({ Name, Value })),
            // Postmark separa lo transaccional de los envíos masivos en "streams" distintos
            MessageStream:
              m.kind === 'transactional'
                ? process.env.LEGATO_POSTMARK_STREAM || 'outbound'
                : process.env.LEGATO_POSTMARK_BROADCAST_STREAM || 'broadcast',
          }),
          signal: timeout,
        }),
      )
    case 'smtp': {
      if (!smtp) {
        const nodemailer = await import('nodemailer')
        smtp = nodemailer.default.createTransport(process.env.LEGATO_SMTP_URL!)
      }
      await smtp.sendMail({
        from: m.from,
        to: m.to,
        subject: m.subject,
        text: m.text,
        html: m.html,
        headers: m.headers,
      })
    }
  }
}

const MAX_ATTEMPTS = 5

/** Envía el email pendiente con el transporte configurado. Tras 5 fallos lo marca como `failed`. */
export async function flushOutbox(limit = 50) {
  const transport = mailTransport()
  if (!transport) return 0
  releaseStaleClaims('email_outbox')
  let sent = 0
  for (const row of all(
    `SELECT * FROM email_outbox WHERE status = 'pending' AND attempts < ? ORDER BY created_at LIMIT ?`,
    MAX_ATTEMPTS,
    limit,
  )) {
    // Otra instancia puede estar vaciando la cola a la vez: solo envía quien reclama el mensaje
    if (!claimOutbox('email_outbox', row.id)) continue
    try {
      const rendered = renderEmail(row)
      await deliver(transport, {
        ...rendered,
        from: fromHeader(row.sender_name),
        to: row.to_email,
        kind: row.kind,
      })
      run(
        `UPDATE email_outbox SET status = 'sent', sent_at = datetime('now'), attempts = attempts + 1, error = NULL WHERE id = ?`,
        row.id,
      )
      sent++
    } catch (e: any) {
      run(
        `UPDATE email_outbox SET attempts = attempts + 1, error = ?,
           status = CASE WHEN attempts + 1 >= ? THEN 'failed' ELSE 'pending' END WHERE id = ?`,
        String(e?.message ?? e).slice(0, 200),
        MAX_ATTEMPTS,
        row.id,
      )
    }
  }
  return sent
}
