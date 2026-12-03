export default defineEventHandler((event) => {
  requireUser(event)
  return { data: { ...pushStatus(), vapidPublicKey: vapidKeys().publicKey } }
})
