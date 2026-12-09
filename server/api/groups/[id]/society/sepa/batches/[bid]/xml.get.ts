export default defineEventHandler((event) => {
  const m = requirePermission(event, 'Society')
  const b = one(
    'SELECT msg_id, xml FROM sepa_batches WHERE id = ? AND group_id = ?',
    getRouterParam(event, 'bid')!,
    m.group_id,
  )
  if (!b) throw createError({ statusCode: 404, statusMessage: 'Remesa no encontrada' })
  setHeader(event, 'content-type', 'application/xml; charset=utf-8')
  setHeader(event, 'content-disposition', `attachment; filename="${b.msg_id}.xml"`)
  return decryptField(b.xml, 'sepa_batches.xml')
})
