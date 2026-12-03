export default defineNuxtPlugin(() => {
  if (!('serviceWorker' in navigator)) return
  // En desarrollo el SW interfiere con los módulos de Vite (sin hash y cambiantes):
  // no se registra y se elimina cualquiera que quedara de una sesión anterior en este origen.
  if (import.meta.dev) {
    navigator.serviceWorker
      .getRegistrations()
      .then((regs) => Promise.all(regs.map((r) => r.unregister())))
      .then(() => ('caches' in window ? caches.keys() : []))
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith('legato-')).map((k) => caches.delete(k))),
      )
      .catch(() => {})
    return
  }
  const register = () =>
    navigator.serviceWorker.register('/sw.js').catch(() => {
      /* sin soporte offline */
    })
  if (document.readyState === 'complete') register()
  else window.addEventListener('load', register, { once: true })
})
