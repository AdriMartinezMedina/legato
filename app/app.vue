<template>
  <div v-if="layout === 'auth'">
    <main><NuxtPage /></main>
    <UiHost />
  </div>

  <div v-else-if="layout === 'public'" class="shell">
    <header class="public-top">
      <NuxtLink to="/" class="brand"><BrandMark />Legato</NuxtLink>
      <nav class="row">
        <NuxtLink v-if="route.path !== '/pricing'" to="/pricing" class="btn btn--ghost"
          >Precios</NuxtLink
        >
        <NuxtLink v-if="!user" to="/login" class="btn">Entrar</NuxtLink>
        <NuxtLink v-else to="/" class="btn">Mis agrupaciones</NuxtLink>
      </nav>
    </header>
    <main class="content"><NuxtPage /></main>
    <LegalFooter />
    <UiHost />
  </div>

  <div v-else :class="['shell', 'shell--app', inGroup && 'has-bottomnav']">
    <AppSidebar :group="openGroup" />
    <div class="grow">
      <header class="topbar">
        <NuxtLink v-if="openGroup" :to="`/groups/${openGroup.id}`" class="topbar__title">
          <span class="avatar avatar--square avatar--sm">{{
            initials(openGroup.displayName)
          }}</span>
          <span class="truncate">{{ openGroup.displayName }}</span>
        </NuxtLink>
        <NuxtLink v-else to="/" class="topbar__title">
          <BrandMark :size="28" />
          <span class="truncate">{{ title }}</span>
        </NuxtLink>
        <NuxtLink
          to="/notifications"
          class="icon-btn"
          :aria-label="unread ? `Avisos, ${unread} sin leer` : 'Avisos'"
        >
          <AppIcon name="bell" :size="22" />
          <span v-if="unread" class="count" aria-hidden="true">{{ unread }}</span>
        </NuxtLink>
        <button
          type="button"
          class="icon-btn"
          aria-label="Menú de la cuenta"
          aria-haspopup="dialog"
          @click="drawer = true"
        >
          <span class="avatar avatar--sm" style="background: var(--ink-muted)">{{
            initials(user?.name)
          }}</span>
        </button>
      </header>
      <main class="content">
        <EmailVerifyBanner v-if="user && user.emailVerified === false" :email="user.email" />
        <ParentalConsentBanner v-if="user?.parentalConsentPending" />
        <NuxtPage />
      </main>
    </div>
    <AppBottomNav v-if="openGroup" :group="openGroup" @more="drawer = true" />
    <NavDrawer v-model:open="drawer" :group="openGroup" />
    <UiHost />
  </div>
</template>

<script setup lang="ts">
const route = useRoute()
const { user } = useAuth()
const { unread, poll } = useNotifications()
const group = useCurrentGroup()
const drawer = ref(false)

// Pantallas de cuenta a pantalla completa (AuthLayout), con o sin sesión
const AUTH_PAGES = [
  '/login',
  '/register',
  '/forgot-password',
  '/reset-password',
  '/unsubscribe',
  '/verify-email',
  '/confirm-email',
  '/parental-consent',
]
const layout = computed(() => {
  if (AUTH_PAGES.includes(route.path)) return 'auth'
  // Los textos legales se leen igual con o sin sesión
  if (!user.value || route.path.startsWith('/oauth/') || route.path.startsWith('/legal'))
    return 'public'
  return 'app'
})
const inGroup = computed(
  () => route.path.startsWith('/groups/') && !!group.value && route.params.id === group.value.id,
)
/** La agrupación abierta, solo mientras se navega por ella. */
const openGroup = computed(() => (inGroup.value ? group.value : null))
const TITLES: Record<string, string> = {
  '/': 'Mis agrupaciones',
  '/welcome': 'Primeros pasos',
  '/pricing': 'Precios',
  '/offers': 'Bolsa de músicos',
  '/portal': 'Mi sociedad',
  '/notifications': 'Avisos',
  '/account': 'Cuenta',
}
const title = computed(() => TITLES[route.path] ?? 'Legato')
watch(
  () => route.fullPath,
  () => (drawer.value = false),
)

onMounted(() => {
  poll()
  const t = setInterval(() => user.value && poll(), 60_000)
  onBeforeUnmount(() => clearInterval(t))
})
watch(user, (u) => (u ? poll() : (unread.value = 0)))
</script>
