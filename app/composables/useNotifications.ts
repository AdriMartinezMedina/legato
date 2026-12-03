export function useNotifications() {
  const unread = useState('unread-notifications', () => 0)
  async function poll() {
    try {
      unread.value = (await $fetch<any>('/api/notifications', { query: { unread: 'true' } })).unread
    } catch {
      /* sin sesión */
    }
  }
  return { unread, poll }
}
