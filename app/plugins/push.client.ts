export default defineNuxtPlugin(() => {
  initNativePush((link) => navigateTo(link))
})
