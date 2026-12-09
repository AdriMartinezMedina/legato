<template>
  <footer class="legal-footer">
    <nav aria-label="Textos legales">
      <NuxtLink v-for="d in LEGAL_DOCS.slice(0, 4)" :key="d.to" :to="d.to">{{ d.label }}</NuxtLink>
    </nav>
  </footer>
</template>

<style scoped>
.legal-footer nav {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-1) var(--space-4);
  font-size: 13px;
}
.legal-footer {
  padding: var(--space-4) var(--space-3);
}
.legal-footer a {
  color: var(--muted);
}
</style>
