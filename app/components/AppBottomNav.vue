<template>
  <nav class="bottomnav" aria-label="Secciones de la agrupación">
    <NuxtLink
      v-for="s in main"
      :key="s.key"
      :to="s.to"
      :aria-current="sectionActive(route.path, s) ? 'page' : undefined"
      ><AppIcon :name="s.icon" :size="22" />{{ s.label }}</NuxtLink
    >
    <button
      type="button"
      :aria-current="moreActive ? 'page' : undefined"
      aria-haspopup="dialog"
      @click="emit('more')"
    >
      <AppIcon name="menu" :size="22" />Más
    </button>
  </nav>
</template>

<script setup lang="ts">
const props = defineProps<{ group: GroupDetail }>()
const emit = defineEmits<{ more: [] }>()
const route = useRoute()
const MAIN = ['agenda', 'members', 'repertoire', 'communications']
const sections = computed(() => groupSections(props.group))
const main = computed(() => sections.value.filter((s) => MAIN.includes(s.key)))
const moreActive = computed(() =>
  sections.value.some((s) => !MAIN.includes(s.key) && sectionActive(route.path, s)),
)
</script>
