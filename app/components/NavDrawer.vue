<template>
  <AppDialog v-model:open="open" :title="group ? 'Más' : 'Menú'">
    <template v-if="group">
      <div class="group-chip" style="border: 0; padding: 0">
        <span class="avatar avatar--square avatar--lg">{{ initials(group.displayName) }}</span>
        <span class="grow">
          <span class="group-chip__name" style="display: block; font-size: 16px">{{
            group.displayName
          }}</span>
          <span class="group-chip__role"
            >{{ [group.musicStyle, group.locality].filter(Boolean).join(' · ') }}
          </span>
        </span>
      </div>
      <div v-if="group.inviteCode" class="field">
        <span class="label">Código de invitación</span>
        <CopyField :value="group.inviteCode" />
      </div>
      <nav v-if="extra.length" class="more-grid" aria-label="Otras secciones">
        <NuxtLink
          v-for="s in extra"
          :key="s.key"
          :to="s.to"
          :aria-current="sectionActive(route.path, s) ? 'page' : undefined"
          @click="open = false"
          ><AppIcon :name="s.icon" :size="22" />{{ s.label }}</NuxtLink
        >
      </nav>
    </template>
    <nav class="navlist" aria-label="Cuenta">
      <NuxtLink to="/" @click="open = false"><AppIcon name="home" />Mis agrupaciones</NuxtLink>
      <NuxtLink v-for="l in links" :key="l.to" :to="l.to" @click="open = false"
        ><AppIcon :name="l.icon" />{{ l.label }}</NuxtLink
      >
      <NuxtLink to="/welcome" @click="open = false"
        ><AppIcon name="sparkles" />Primeros pasos</NuxtLink
      >
      <NuxtLink to="/pricing" @click="open = false"><AppIcon name="tag" />Precios</NuxtLink>
      <button type="button" @click="out"><AppIcon name="logout" />Salir · {{ user?.name }}</button>
    </nav>
  </AppDialog>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail | null }>()
const open = defineModel<boolean>('open', { default: false })
const route = useRoute()
const { user, logout } = useAuth()
const MAIN = ['agenda', 'members', 'repertoire', 'communications']
const extra = computed(() => groupSections(props.group).filter((s) => !MAIN.includes(s.key)))
const links = GLOBAL_LINKS.filter((l) => l.to !== '/notifications')
async function out() {
  open.value = false
  await logout()
}
</script>
