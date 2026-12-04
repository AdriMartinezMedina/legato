// true en escritorio (≥ 1024 px): paneles laterales en vez de hojas. En el servidor, false.
export function useIsDesktop() {
  const isDesktop = ref(false)
  onMounted(() => {
    const mq = window.matchMedia('(min-width: 1024px)')
    isDesktop.value = mq.matches
    const on = (e: MediaQueryListEvent) => (isDesktop.value = e.matches)
    mq.addEventListener('change', on)
    onBeforeUnmount(() => mq.removeEventListener('change', on))
  })
  return isDesktop
}
