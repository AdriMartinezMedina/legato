export function useAuth() {
  const user = useState<{
    id: string
    email: string
    name: string
    emailVerified?: boolean
    parentalConsentPending?: boolean
  } | null>('user', () => null)
  const headers = useRequestHeaders(['cookie'])

  async function refresh() {
    const res = await $fetch<{ data: typeof user.value }>('/api/auth/me', { headers })
    user.value = res.data
    return user.value
  }
  async function logout() {
    // Este dispositivo deja de recibir avisos de la cuenta que se cierra
    await disablePush().catch(() => {})
    await $fetch('/api/auth/logout', { method: 'POST' })
    // El service worker cachea datos privados: se vacía al salir
    if ('serviceWorker' in navigator) navigator.serviceWorker.controller?.postMessage('clear')
    if ('caches' in window) await Promise.all((await caches.keys()).map((k) => caches.delete(k)))
    user.value = null
    await navigateTo('/login')
  }
  return { user, refresh, logout }
}

/** Mensaje legible de un error de `$fetch` (statusMessage del servidor) o de cualquier otro. */
export function errorMessage(e: unknown): string {
  const err = e as { data?: { statusMessage?: string }; statusMessage?: string; message?: string }
  return err?.data?.statusMessage || err?.statusMessage || err?.message || 'Error inesperado'
}
