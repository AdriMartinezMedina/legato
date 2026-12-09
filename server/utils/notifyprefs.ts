/**
 * Preferencias de aviso por categoría y canal. Se guardan en `users.notify_prefs` solo las
 * excepciones (`{"events":{"email":false}}`): todo lo que no aparece está activado. Encima siguen
 * los interruptores generales `notify_email` y `notify_push` de la cuenta.
 */
export const NOTIFY_CHANNELS = ['app', 'email', 'push'] as const
export type NotifyChannel = (typeof NOTIFY_CHANNELS)[number]

export const NOTIFY_CATEGORIES = {
  events: {
    label: 'Eventos',
    description: 'Convocatorias nuevas y cancelaciones',
    types: ['event_created', 'event_cancelled'],
  },
  reminders: {
    label: 'Recordatorios',
    description: 'Confirma tu asistencia y avisos el mismo día',
    types: ['reminder'],
  },
  communications: {
    label: 'Comunicados',
    description: 'Anuncios y encuestas de tus agrupaciones',
    types: ['post', 'survey'],
  },
  offers: {
    label: 'Bolsa de músicos',
    description: 'Respuestas a tus candidaturas',
    types: ['application_selected'],
  },
  society: {
    label: 'Sociedad',
    description: 'Solicitudes de alta de socios (juntas)',
    types: ['society'],
  },
} as const
export type NotifyCategory = keyof typeof NOTIFY_CATEGORIES

export const isNotifyCategory = (c: string): c is NotifyCategory =>
  Object.prototype.hasOwnProperty.call(NOTIFY_CATEGORIES, c)

/** Categoría de un tipo de aviso; los tipos sin categoría no se pueden silenciar. */
export function categoryOf(type: string): NotifyCategory | null {
  for (const [k, c] of Object.entries(NOTIFY_CATEGORIES))
    if ((c.types as readonly string[]).includes(type)) return k as NotifyCategory
  return null
}

export type NotifyMatrix = Record<NotifyCategory, Record<NotifyChannel, boolean>>

/** Matriz completa (todo activado salvo las excepciones guardadas). Tolera JSON roto o antiguo. */
export function notifyMatrix(raw: string | null | undefined): NotifyMatrix {
  let saved: any
  try {
    saved = JSON.parse(raw || '{}')
  } catch {
    saved = null
  }
  const out = {} as NotifyMatrix
  for (const cat of Object.keys(NOTIFY_CATEGORIES) as NotifyCategory[]) {
    out[cat] = {} as Record<NotifyChannel, boolean>
    for (const ch of NOTIFY_CHANNELS) out[cat][ch] = saved?.[cat]?.[ch] !== false
  }
  return out
}

/** Guarda la matriz con solo las excepciones (los `false`). */
export function serializeMatrix(m: NotifyMatrix) {
  const out: Record<string, Record<string, false>> = {}
  for (const [cat, chans] of Object.entries(m))
    for (const [ch, on] of Object.entries(chans)) if (!on) (out[cat] ??= {})[ch] = false
  return JSON.stringify(out)
}

/** ¿Quiere el usuario este tipo de aviso por este canal? (sin contar los interruptores generales) */
export function wantsNotify(raw: string | null | undefined, type: string, channel: NotifyChannel) {
  const cat = categoryOf(type)
  return cat ? notifyMatrix(raw)[cat][channel] : true
}

export function setNotifyPref(
  userId: string,
  changes: Partial<Record<NotifyCategory, Partial<Record<NotifyChannel, boolean>>>>,
) {
  const row = one<{ notify_prefs: string }>('SELECT notify_prefs FROM users WHERE id = ?', userId)
  if (!row) return null
  const m = notifyMatrix(row.notify_prefs)
  for (const [cat, chans] of Object.entries(changes))
    if (isNotifyCategory(cat))
      for (const [ch, on] of Object.entries(chans ?? {}))
        if ((NOTIFY_CHANNELS as readonly string[]).includes(ch) && typeof on === 'boolean')
          m[cat][ch as NotifyChannel] = on
  run('UPDATE users SET notify_prefs = ? WHERE id = ?', serializeMatrix(m), userId)
  return m
}
