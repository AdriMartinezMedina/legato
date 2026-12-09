export default defineEventHandler((event): Api<SessionUser | null> => {
  const user = getUser(event)
  return { data: user ? { ...user, ...accountFlags(user.id) } : null }
})
