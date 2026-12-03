export default defineEventHandler((event) => {
  endSession(event)
  return { data: { ok: true } }
})
