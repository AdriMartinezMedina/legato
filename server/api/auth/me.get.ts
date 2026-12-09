export default defineEventHandler((event) => {
  const user = getUser(event)
  return { data: user ? { ...user, emailVerified: isEmailVerified(user.id) } : null }
})
