export default defineNuxtRouteMiddleware(async (to) => {
  const { user, refresh } = useAuth()
  if (!user.value) await refresh()
  const isPublic =
    to.path === '/login' ||
    to.path === '/register' ||
    to.path === '/forgot-password' ||
    to.path === '/reset-password' ||
    to.path === '/pricing' ||
    to.path === '/unsubscribe' ||
    to.path === '/verify-email' ||
    to.path === '/confirm-email' ||
    to.path === '/parental-consent' ||
    to.path.startsWith('/legal') ||
    to.path.startsWith('/s/')
  if (!user.value && !isPublic) return navigateTo({ path: '/login', query: { next: to.fullPath } })
  if (user.value && (to.path === '/login' || to.path === '/register')) return navigateTo('/')
})
