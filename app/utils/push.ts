// Cliente de notificaciones push: Web Push en navegador/PWA y @capacitor-firebase/messaging en las apps nativas.
const LS_TOKEN = 'legato.pushToken'
const LS_ON = 'legato.pushEnabled'

/** Lo que usamos de @capacitor-firebase/messaging (el plugin solo existe en las apps nativas). */
interface FirebaseMessagingPlugin {
  requestPermissions(): Promise<{ receive: string }>
  getToken(): Promise<{ token: string }>
  deleteToken?(): Promise<void>
  addListener(
    event: 'notificationActionPerformed',
    cb: (a: { notification?: { data?: { link?: unknown } } }) => void,
  ): unknown
}
interface CapacitorGlobal {
  isNativePlatform?(): boolean
  getPlatform(): string
  Plugins?: { FirebaseMessaging?: FirebaseMessagingPlugin }
}
const cap = () =>
  typeof window !== 'undefined'
    ? (window as Window & { Capacitor?: CapacitorGlobal }).Capacitor
    : undefined
const nativePlugin = () =>
  cap()?.isNativePlatform?.() ? cap()?.Plugins?.FirebaseMessaging : undefined

export const pushSupported = () => {
  if (typeof window === 'undefined') return false
  if (nativePlugin()) return true
  // En `nuxt dev` no hay service worker (ver plugins/pwa.client.ts): Web Push solo con el build.
  if (import.meta.dev) return false
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window
}
export const pushIsNative = () => !!nativePlugin()

function keyToBytes(b64: string) {
  const raw = atob(b64.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(raw, (c) => c.charCodeAt(0))
}

async function nativeRegister(): Promise<string> {
  const P = nativePlugin()
  if (!P) throw new Error('Notificaciones nativas no disponibles')
  const perm = await P.requestPermissions()
  if (perm.receive !== 'granted') throw new Error('Has denegado el permiso de notificaciones')
  const { token } = await P.getToken()
  if (!token) throw new Error('No se pudo registrar el dispositivo')
  return token
}

/** Pide permiso, registra este dispositivo en el servidor y lo recuerda para renovarlo. */
export async function enablePush() {
  if (nativePlugin()) {
    const token = await nativeRegister()
    await $fetch('/api/push/subscribe', {
      method: 'POST',
      body: { kind: 'fcm', token, platform: cap()?.getPlatform() === 'ios' ? 'ios' : 'android' },
    })
    localStorage.setItem(LS_TOKEN, token)
  } else {
    if ((await Notification.requestPermission()) !== 'granted')
      throw new Error('Has denegado el permiso de notificaciones')
    const reg = await navigator.serviceWorker.ready
    const { data } = await $fetch<Api<{ vapidPublicKey: string }>>('/api/push/config')
    const sub =
      (await reg.pushManager.getSubscription()) ??
      (await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: keyToBytes(data.vapidPublicKey),
      }))
    await $fetch('/api/push/subscribe', {
      method: 'POST',
      body: { kind: 'web', subscription: sub.toJSON() },
    })
  }
  localStorage.setItem(LS_ON, '1')
}

/** Da de baja este dispositivo (servidor y navegador). Se usa al desactivar y al cerrar sesión. */
export async function disablePush() {
  try {
    if (nativePlugin()) {
      const token = localStorage.getItem(LS_TOKEN)
      if (token)
        await $fetch('/api/push/unsubscribe', { method: 'POST', body: { endpoint: token } })
      localStorage.removeItem(LS_TOKEN)
      await nativePlugin()?.deleteToken?.()
    } else if (pushSupported()) {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription()
      if (sub) {
        await $fetch('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } })
        await sub.unsubscribe()
      }
    }
  } finally {
    localStorage.removeItem(LS_ON)
  }
}

export async function pushEnabledHere() {
  if (!pushSupported()) return false
  if (nativePlugin()) return !!localStorage.getItem(LS_TOKEN)
  if (Notification.permission !== 'granted') return false
  return !!(await (await navigator.serviceWorker.ready).pushManager.getSubscription())
}

/** App nativa: abre la pantalla indicada al tocar una notificación y renueva el token si cambió. */
export function initNativePush(navigate: (link: string) => void) {
  const P = nativePlugin()
  if (!P) return
  P.addListener('notificationActionPerformed', (a) => {
    const link = a?.notification?.data?.link
    if (typeof link === 'string' && link.startsWith('/')) navigate(link)
  })
  if (localStorage.getItem(LS_ON)) enablePush().catch(() => {})
}
