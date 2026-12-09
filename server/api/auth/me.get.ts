export default defineEventHandler((event) => {
  const user = getUser(event)
  return { data: user ? { ...user, ...accountFlags(user.id) } : null }
})
