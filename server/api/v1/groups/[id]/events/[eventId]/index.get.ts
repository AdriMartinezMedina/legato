export default defineV1((event) => {
  const m = requireMember(event)
  return { data: eventDetail(m, getRouterParam(event, 'eventId')!) }
})
