<template>
  <aside class="sidebar" aria-label="Navegación principal">
    <NuxtLink to="/" class="brand"><BrandMark />Legato</NuxtLink>

    <template v-if="group">
      <NuxtLink to="/" class="group-chip" title="Cambiar de agrupación">
        <span class="avatar avatar--square">{{ initials(group.displayName) }}</span>
        <span class="grow">
          <span class="group-chip__name truncate" style="display: block">{{
            group.displayName
          }}</span>
          <span class="group-chip__role">{{ ROLE_LABEL[group.membership?.role] }}</span>
        </span>
        <AppIcon name="chevron_down" :size="16" />
      </NuxtLink>
      <nav class="navlist" aria-label="Secciones de la agrupación">
        <NuxtLink
          v-for="s in sections"
          :key="s.key"
          :to="s.to"
          :aria-current="sectionActive(route.path, s) ? 'page' : undefined"
          ><AppIcon :name="s.icon" />{{ s.label }}</NuxtLink
        >
      </nav>
    </template>
    <nav v-else class="navlist" aria-label="Inicio">
      <NuxtLink to="/" :aria-current="route.path === '/' ? 'page' : undefined"
        ><AppIcon name="home" />Mis agrupaciones</NuxtLink
      >
      <NuxtLink to="/welcome" :aria-current="route.path === '/welcome' ? 'page' : undefined"
        ><AppIcon name="sparkles" />Primeros pasos</NuxtLink
      >
      <NuxtLink to="/pricing" :aria-current="route.path === '/pricing' ? 'page' : undefined"
        ><AppIcon name="tag" />Precios</NuxtLink
      >
    </nav>

    <div class="sidebar__foot">
      <nav class="navlist" aria-label="Cuenta">
        <NuxtLink
          v-for="l in GLOBAL_LINKS"
          :key="l.to"
          :to="l.to"
          :aria-current="route.path === l.to ? 'page' : undefined"
          ><AppIcon :name="l.icon" />{{ l.label
          }}<span v-if="l.to === '/notifications' && unread" class="count"
            ><span class="sr-only">sin leer: </span>{{ unread }}</span
          ></NuxtLink
        >
      </nav>
      <div class="sidebar__user">
        <span class="avatar avatar--sm" style="background: var(--ink-muted)">{{
          initials(user?.name)
        }}</span>
        <span class="grow truncate" style="font-size: 14px; font-weight: 600">{{
          user?.name
        }}</span>
        <button type="button" class="btn btn--ghost btn--sm" @click="logout">
          <AppIcon name="logout" :size="16" />Salir
        </button>
      </div>
      <NuxtLink to="/legal/privacidad" class="sidebar__legal">Privacidad y legal</NuxtLink>
    </div>
  </aside>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail | null }>()
const route = useRoute()
const { user, logout } = useAuth()
const { unread } = useNotifications()
const sections = computed(() => groupSections(props.group))
</script>
