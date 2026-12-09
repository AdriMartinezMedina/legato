<template>
  <div v-if="info?.subprocessors.length" class="table-wrap">
    <table class="rtable">
      <thead>
        <tr>
          <th>Proveedor</th>
          <th>Para qué</th>
          <th>Ubicación</th>
        </tr>
      </thead>
      <tbody>
        <tr v-for="p in info.subprocessors" :key="p.name">
          <td class="primary-cell">{{ p.name }}</td>
          <td data-label="Para qué">{{ p.purpose }}</td>
          <td data-label="Ubicación">{{ p.location }}</td>
        </tr>
      </tbody>
    </table>
  </div>
  <p v-else class="muted">Esta instalación no usa proveedores externos para tratar datos.</p>
</template>

<script setup lang="ts">
defineProps<{ info: LegalInfo | null }>()
</script>
