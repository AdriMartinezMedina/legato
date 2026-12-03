export default defineEventHandler(async (event) => {
  const m = requirePermission(event, 'Events')
  const b = await parseBody(event, eventSchema)
  const result = createEvents(m, b)
  setResponseStatus(event, 201)
  return { data: result }
})
