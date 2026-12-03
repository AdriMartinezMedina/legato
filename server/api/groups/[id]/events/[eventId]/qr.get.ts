import QRCode from 'qrcode'

export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const eventId = getRouterParam(event, 'eventId')!
  const e = one('SELECT qr_token FROM events WHERE id = ? AND group_id = ?', eventId, m.group_id)
  if (!e?.qr_token) throw createError({ statusCode: 404, statusMessage: 'Evento no encontrado' })
  const dataUrl = await QRCode.toDataURL(e.qr_token, { margin: 1, width: 280 })
  return { data: { token: e.qr_token, dataUrl } }
})
