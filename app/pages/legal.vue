<template>
  <div class="page legal">
    <nav class="legal__nav" aria-label="Textos legales">
      <NuxtLink
        v-for="d in LEGAL_DOCS"
        :key="d.to"
        :to="d.to"
        :aria-current="route.path === d.to ? 'page' : undefined"
        >{{ d.label }}</NuxtLink
      >
    </nav>
    <article class="legal__doc card">
      <NuxtPage />
    </article>
  </div>
</template>

<script setup lang="ts">
const route = useRoute()
</script>

<style scoped>
.legal {
  display: grid;
  gap: var(--space-5);
  max-width: 920px;
  margin: 0 auto;
}
.legal__nav {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.legal__nav a {
  padding: 6px 12px;
  border-radius: 999px;
  border: 1px solid var(--line);
  text-decoration: none;
  color: inherit;
  font-size: 14px;
}
.legal__nav a[aria-current='page'] {
  background: var(--brand);
  border-color: var(--brand);
  color: var(--on-brand);
}
.legal__doc {
  line-height: 1.65;
}
.legal__doc :deep(h1) {
  margin-top: 0;
}
.legal__doc :deep(h2) {
  margin-top: var(--space-6);
  font-size: 1.15rem;
}
.legal__doc :deep(ul) {
  padding-left: var(--space-5);
}
.legal__doc :deep(li + li) {
  margin-top: var(--space-1);
}
</style>
