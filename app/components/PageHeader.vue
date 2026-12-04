<template>
  <header class="page-header">
    <div class="page-header__text">
      <nav v-if="crumbs?.length" class="page-header__crumbs overline" aria-label="Migas">
        <template v-for="(c, i) in crumbs" :key="i">
          <NuxtLink v-if="c.to" :to="c.to">{{ c.label }}</NuxtLink>
          <span v-else>{{ c.label }}</span>
          <span v-if="i < crumbs.length - 1" aria-hidden="true"> / </span>
        </template>
      </nav>
      <p v-else-if="overline" class="overline">{{ overline }}</p>
      <h1>
        <slot name="title">{{ title }}</slot>
      </h1>
      <p v-if="subtitle || $slots.subtitle" class="page-header__sub">
        <slot name="subtitle">{{ subtitle }}</slot>
      </p>
    </div>
    <div v-if="$slots.actions" class="page-header__actions"><slot name="actions" /></div>
  </header>
</template>

<script setup lang="ts">
defineProps<{
  title?: string
  subtitle?: string
  overline?: string
  crumbs?: { label: string; to?: string }[]
}>()
</script>
