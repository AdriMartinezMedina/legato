export function useNotifications() {
  const unread = useState('unread-notifications', () => 0)
  async function poll() {
    try {
      unread.value = (
        await $fetch<Api<AppNotification[], { unread: number }>>('/api/notifications', {
          query: { unread: 'true' },
        })
      ).unread
    } catch {
      /* sin sesión */
    }
  }
  return { unread, poll }
}
