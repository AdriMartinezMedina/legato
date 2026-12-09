export default defineEventHandler((event): Api<EventDetail> => {
  const m = requireMember(event)
  return { data: eventDetail(m, getRouterParam(event, 'eventId')!) }
})
