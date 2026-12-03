import { z } from 'zod'

const b64Len = (s: string, n: number) => Buffer.from(s, 'base64url').length === n

const schema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('web'),
    subscription: z.object({
      endpoint: z.string().max(2000),
      keys: z.object({
        p256dh: z
          .string()
          .max(200)
          .refine((s) => b64Len(s, 65)),
        auth: z
          .string()
          .max(100)
          .refine((s) => b64Len(s, 16)),
      }),
    }),
  }),
  z.object({
    kind: z.literal('fcm'),
    token: z.string().min(20).max(4096),
    platform: z.enum(['android', 'ios']),
  }),
])

const MAX_DEVICES = 10

export default defineEventHandler(async (event) => {
  const u = requireUser(event)
  const b = await parseBody(event, schema)
  const endpoint = b.kind === 'web' ? b.subscription.endpoint : b.token
  if (b.kind === 'web') assertPushEndpoint(endpoint)
  else if (!pushStatus().fcm)
    throw createError({
      statusCode: 501,
      statusMessage: 'Las notificaciones de la app nativa no están configuradas en el servidor',
    })

  run(
    `INSERT INTO push_subscriptions (id, user_id, kind, endpoint, p256dh, auth, platform) VALUES (?,?,?,?,?,?,?)
       ON CONFLICT(endpoint) DO UPDATE SET user_id = excluded.user_id, p256dh = excluded.p256dh, auth = excluded.auth, platform = excluded.platform, failures = 0`,
    uid(),
    u.id,
    b.kind,
    endpoint,
    b.kind === 'web' ? b.subscription.keys.p256dh : null,
    b.kind === 'web' ? b.subscription.keys.auth : null,
    b.kind === 'fcm' ? b.platform : 'web',
  )
  run(
    `DELETE FROM push_subscriptions WHERE user_id = ? AND id NOT IN (SELECT id FROM push_subscriptions WHERE user_id = ? ORDER BY created_at DESC, rowid DESC LIMIT ?)`,
    u.id,
    u.id,
    MAX_DEVICES,
  )
  setResponseStatus(event, 201)
  return { data: { subscribed: true } }
})
