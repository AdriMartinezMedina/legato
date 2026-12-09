<template>
  <div v-if="loading" class="stack-sm" aria-busy="true">
    <div class="skeleton" style="height: 72px" />
    <div class="skeleton" style="height: 72px" />
  </div>
  <ul v-else-if="apps.length" class="rows">
    <li v-for="a in apps" :key="a.id" class="app">
      <span class="avatar" aria-hidden="true">{{ initials(a.name) }}</span>
      <span class="grow stack-sm" style="gap: 0">
        <span class="title">{{ a.name }}</span>
        <a :href="`mailto:${a.email}`" class="app__mail">{{ a.email }}</a>
        <span v-if="a.message" class="muted pre">«{{ a.message }}»</span>
      </span>
      <StatusBadge kind="application" :value="a.status" />
      <span class="actions app__actions">
        <button type="button" class="btn btn--sm" @click="emit('mark', a, 'selected')">
          <AppIcon name="check" :size="16" />Seleccionar
        </button>
        <button type="button" class="btn btn--ghost btn--sm" @click="emit('mark', a, 'discarded')">
          Descartar
        </button>
      </span>
    </li>
  </ul>
  <p v-else class="muted">Todavía no hay candidaturas.</p>
</template>

<script setup lang="ts">
defineProps<{ apps: OfferApplication[]; loading?: boolean }>()
const emit = defineEmits<{ mark: [app: OfferApplication, status: string] }>()
</script>

<style scoped>
.app {
  align-items: flex-start !important;
}
.app__mail {
  font-size: 14px;
  overflow-wrap: anywhere;
}
.app__actions {
  width: 100%;
  justify-content: flex-end;
}
</style>
