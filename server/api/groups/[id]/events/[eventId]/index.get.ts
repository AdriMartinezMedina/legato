export default defineEventHandler((event) => {
  const m = requireMember(event)
  return { data: eventDetail(m, getRouterParam(event, 'eventId')!) }
})
