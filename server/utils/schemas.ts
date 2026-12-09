import { z } from 'zod'

export const registerSchema = z
  .object({
    name: z.string().trim().min(1).max(100),
    email: z.string().trim().toLowerCase().email(),
    password: z.string().min(8).max(200),
    acceptTerms: z.literal(true, {
      message: 'Debes aceptar los términos y la política de privacidad',
    }),
    // Menor de 14 años: hace falta la autorización de su madre, padre o tutor
    minor: z.boolean().default(false),
    guardianName: z.string().trim().min(2).max(100).optional(),
    guardianEmail: z.string().trim().toLowerCase().email().optional(),
  })
  .superRefine((v, ctx) => {
    if (!v.minor) return
    if (!v.guardianName || !v.guardianEmail)
      ctx.addIssue({
        code: 'custom',
        path: ['guardianEmail'],
        message: 'Indica el nombre y el email de tu madre, padre o tutor',
      })
    else if (v.guardianEmail === v.email)
      ctx.addIssue({
        code: 'custom',
        path: ['guardianEmail'],
        message: 'El email del tutor debe ser distinto del tuyo',
      })
  })
export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(1),
})
export const forgotPasswordSchema = z.object({
  email: z.string().trim().toLowerCase().email(),
})
export const resetPasswordSchema = z.object({
  token: z.string().regex(/^[a-f0-9]{64}$/),
  password: registerSchema.shape.password,
})

export const groupSchema = z.object({
  displayName: z.string().trim().min(2).max(100),
  musicStyle: z.string().trim().max(60).optional(),
  locality: z.string().trim().max(100).optional(),
  country: z.string().trim().max(60).optional(),
  mainInstrumentId: z.string().optional(),
  referralCode: z.string().trim().max(20).optional(),
})

export const eventSchema = z.object({
  type: z.enum(['practice', 'performance', 'other']),
  title: z.string().trim().min(1).max(150),
  description: z.string().max(5000).optional(),
  startsAt: z.string().datetime({ local: true }),
  endsAt: z.string().datetime({ local: true }).optional(),
  timezone: z.string().default('Europe/Madrid'),
  locality: z.string().max(100).optional(),
  online: z.boolean().default(false),
  videoURL: z.string().url().optional(),
  maxAttendance: z.number().int().positive().optional(),
  repeat: z
    .object({
      frequency: z.enum(['weekly', 'biweekly', 'monthly']),
      until: z.string().datetime({ local: true }),
    })
    .optional(),
  memberIds: z.array(z.string()).optional(),
  templateId: z.string().optional(),
  location: z
    .object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) })
    .optional(),
  questions: z
    .array(
      z.object({
        block: z.enum(['confirm', 'decline']),
        title: z.string().trim().min(1).max(200),
        options: z.array(z.string().trim().min(1).max(100)).max(20).default([]),
        allowNotes: z.boolean().default(false),
        multiselect: z.boolean().default(false),
      }),
    )
    .max(40)
    .optional(),
})

export const seasonSchema = z.object({
  title: z.string().trim().min(1).max(80),
  startAt: z.string().date(),
  endAt: z.string().date(),
})

export const checkinSchema = z.discriminatedUnion('via', [
  z.object({ via: z.literal('QR'), token: z.string().min(8) }),
  z.object({ via: z.literal('GeoLoc'), lat: z.number(), lng: z.number() }),
])

export const communicationSchema = z
  .object({
    format: z.enum(['post', 'survey']),
    title: z.string().trim().min(1).max(150),
    body: z.string().max(5000).optional(),
    options: z.array(z.string().trim().min(1).max(100)).max(10).default([]),
    anonymous: z.boolean().default(false),
    closesAt: z.string().datetime({ local: true }).optional(),
  })
  .refine((v) => v.format === 'post' || v.options.length >= 2, {
    message: 'Una encuesta necesita al menos 2 opciones',
  })

export const voteSchema = z.object({ optionIdx: z.number().int().min(0) })

export const paymentSchema = z.object({
  type: z.enum(['income', 'expense']),
  concept: z.string().trim().min(1).max(150),
  amount: z.number().positive().max(1e7),
  currency: z.string().length(3).toUpperCase().default('EUR'),
  method: z.enum(['cash', 'transfer']).optional(),
  membershipId: z.string().optional(),
  eventId: z.string().optional(),
  note: z.string().max(500).optional(),
})
export const paymentUpdateSchema = z.object({
  status: z.enum(['pending', 'paid', 'cancelled']),
  method: z.enum(['cash', 'transfer']).optional(),
})
export const paymentGenerateSchema = z.object({
  amount: z.number().positive().max(1e7),
  concept: z.string().trim().min(1).max(150).optional(),
  currency: z.string().length(3).toUpperCase().default('EUR'),
})

export const inventorySchema = z.object({
  category: z.string().trim().min(1).max(60),
  name: z.string().trim().min(1).max(120),
  serial: z.string().max(60).optional(),
  notes: z.string().max(500).optional(),
})
export const inventoryAssignSchema = z.object({
  membershipId: z.string().nullable(),
  status: z.enum(['available', 'onHold', 'retired']).optional(),
})

export const offerSchema = z.object({
  title: z.string().trim().min(1).max(150),
  description: z.string().max(3000).optional(),
  instrumentId: z.string().optional(),
  eventId: z.string().optional(),
  deadlineAt: z.string().datetime({ local: true }).optional(),
})
export const applySchema = z.object({ message: z.string().max(1000).optional() })
export const applicationUpdateSchema = z.object({
  status: z.enum(['viewed', 'selected', 'discarded']),
})

export const layoutSchema = z.object({
  name: z.string().trim().min(1).max(80),
  kind: z.enum(['auditorium', 'parade']),
  positions: z
    .array(
      z.object({
        membershipId: z.string(),
        x: z.number().min(0).max(100),
        y: z.number().min(0).max(100),
      }),
    )
    .max(300),
})

export const templateSchema = z.object({
  name: z.string().trim().min(1).max(80),
  memberIds: z.array(z.string()).min(1),
})

export function distanceMeters(lat1: number, lng1: number, lat2: number, lng2: number) {
  const rad = (d: number) => (d * Math.PI) / 180
  const a =
    Math.sin(rad(lat2 - lat1) / 2) ** 2 +
    Math.cos(rad(lat1)) * Math.cos(rad(lat2)) * Math.sin(rad(lng2 - lng1) / 2) ** 2
  return 6371000 * 2 * Math.asin(Math.sqrt(a))
}

export const rsvpSchema = z.object({
  forecast: z.enum(['confirmed', 'declined']).nullable(),
  declineReason: z.string().max(200).optional(),
  declineNote: z.string().max(500).optional(),
  answers: z
    .array(
      z.object({
        questionId: z.string(),
        answers: z.array(z.string().max(100)).max(20).default([]),
        note: z.string().max(500).optional(),
      }),
    )
    .max(40)
    .optional(),
})

export const attendanceSchema = z.object({
  membershipId: z.string(),
  attended: z.boolean().nullable(),
  remarks: z.string().max(500).optional(),
})

export const pieceSchema = z.object({
  title: z.string().trim().min(1).max(150),
  composer: z.string().trim().max(100).optional(),
  tags: z.array(z.string().max(30)).max(20).default([]),
})

export const placeholderSchema = z.object({
  displayName: z.string().trim().min(1).max(100),
  mainInstrumentId: z.string().optional(),
})

export async function parseBody<T extends z.ZodType>(event: any, schema: T): Promise<z.infer<T>> {
  const body = await readBody(event)
  const r = schema.safeParse(body)
  if (!r.success)
    throw createError({
      statusCode: 400,
      statusMessage: 'Datos inválidos',
      data: z.flattenError(r.error),
    })
  return r.data
}

const pad = (n: number) => String(n).padStart(2, '0')
const fmt = (d: Date) =>
  `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`

/** Genera fechas de una serie (hora local sin offset, aritmética en UTC para evitar saltos DST). Máx. 50. */
export function expandRecurrence(
  startsAt: string,
  frequency: 'weekly' | 'biweekly' | 'monthly',
  until: string,
): string[] {
  const start = new Date(startsAt.replace(/(Z|[+-]\d\d:\d\d)$/, '') + 'Z')
  const end = new Date(until.replace(/(Z|[+-]\d\d:\d\d)$/, '') + 'Z')
  const out: string[] = []
  for (let i = 0; i < 50; i++) {
    const d = new Date(start)
    if (frequency === 'monthly') {
      d.setUTCMonth(start.getUTCMonth() + i)
      if (d.getUTCDate() !== start.getUTCDate()) d.setUTCDate(0) // fin de mes más corto
    } else {
      d.setUTCDate(start.getUTCDate() + i * (frequency === 'weekly' ? 7 : 14))
    }
    if (d > end) break
    out.push(fmt(d))
  }
  return out
}
