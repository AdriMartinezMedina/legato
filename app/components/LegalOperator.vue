<template>
  <p v-if="!info?.operator.configured" class="notice notice--danger" role="alert">
    <AppIcon name="alert" />Esta instalación aún no ha configurado los datos de su titular
    (LEGATO_LEGAL_*). Hasta entonces, estos textos no identifican a nadie.
  </p>
  <dl v-else class="legal-id">
    <dt>Titular</dt>
    <dd>{{ info.operator.name }}</dd>
    <dt>NIF</dt>
    <dd>{{ info.operator.nif }}</dd>
    <dt>Domicilio</dt>
    <dd>{{ info.operator.address }}</dd>
    <dt>Contacto</dt>
    <dd>
      <a :href="`mailto:${info.operator.email}`">{{ info.operator.email }}</a>
    </dd>
    <template v-if="info.operator.dpoEmail">
      <dt>Delegado de protección de datos</dt>
      <dd>
        <a :href="`mailto:${info.operator.dpoEmail}`">{{ info.operator.dpoEmail }}</a>
      </dd>
    </template>
    <template v-if="info.operator.registry">
      <dt>Registro</dt>
      <dd>{{ info.operator.registry }}</dd>
    </template>
  </dl>
</template>

<script setup lang="ts">
defineProps<{ info: LegalInfo | null }>()
</script>

<style scoped>
.legal-id {
  display: grid;
  grid-template-columns: max-content minmax(0, 1fr);
  gap: var(--space-1) var(--space-4);
  margin: 0;
}
.legal-id dt {
  font-weight: 600;
}
.legal-id dd {
  margin: 0;
  overflow-wrap: anywhere;
}
</style>
