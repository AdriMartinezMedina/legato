const GEO_RADIUS_M = 150

export default defineEventHandler(async (event) => {
  const m = requireMember(event)
  const eventId = getRouterParam(event, 'eventId')!
  const b = await parseBody(event, checkinSchema)
  const e = one(
    'SELECT starts_at, ends_at, lat, lng, qr_token, cancelled_at FROM events WHERE id = ? AND group_id = ?',
    eventId,
    m.group_id,
  )
  if (!e) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  if (e.cancelled_at)
    throw createError({ statusCode: 409, statusMessage: 'El evento está cancelado' })

  const start = new Date(e.starts_at + 'Z').getTime()
  const end = e.ends_at ? new Date(e.ends_at + 'Z').getTime() : start + 3 * 3600e3
  // Las fechas guardadas son hora local del evento sin offset: se compara con la hora actual en su zona horaria
  const tz = one('SELECT timezone FROM events WHERE id = ?', eventId)!.timezone
  const wall = new Intl.DateTimeFormat('sv-SE', {
    timeZone: tz,
    dateStyle: 'short',
    timeStyle: 'medium',
  }).format(new Date())
  const localNow = new Date(wall.replace(' ', 'T') + 'Z').getTime()
  if (localNow < start - 2 * 3600e3 || localNow > end + 3600e3) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Fuera de la ventana de registro del evento',
    })
  }

  if (b.via === 'QR') {
    if (b.token !== e.qr_token)
      throw createError({ statusCode: 403, statusMessage: 'QR no válido' })
  } else {
    if (e.lat === null || e.lng === null)
      throw createError({ statusCode: 400, statusMessage: 'El evento no tiene ubicación' })
    if (distanceMeters(b.lat, b.lng, e.lat, e.lng) > GEO_RADIUS_M) {
      throw createError({
        statusCode: 403,
        statusMessage: 'Estás demasiado lejos del lugar del evento',
      })
    }
  }
  const r = run(
    `UPDATE event_players SET attended = 1, attended_at = ?, attended_via = ? WHERE event_id = ? AND membership_id = ?`,
    new Date().toISOString(),
    b.via,
    eventId,
    m.id,
  )
  if (!r.changes)
    throw createError({ statusCode: 403, statusMessage: 'No estás convocado a este evento' })
  return { data: { attendedVia: b.via } }
})
