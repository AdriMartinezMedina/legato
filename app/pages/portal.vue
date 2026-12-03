<template>
  <div class="narrow">
    <h1>Mi sociedad</h1>
    <p v-if="!list.length" class="muted">
      Todavía no estás vinculado como socio a ninguna sociedad. Pide a la junta que enlace tu
      cuenta.
    </p>
    <div v-for="s in list" :key="s.id" class="card">
      <h2>{{ s.groupName }}</h2>
      <p>
        {{ s.fullName }} · <span class="badge">{{ s.status }}</span>
        <span v-if="s.plan"> · {{ s.plan.name }} ({{ eur(s.plan.amountCents) }})</span>
      </p>
      <p :class="s.upToDate ? 'muted' : 'error'">
        {{ s.upToDate ? 'Estás al corriente de pago.' : 'Tienes cuotas pendientes vencidas.' }}
      </p>
      <p v-if="s.mandate" class="muted">
        Domiciliación: {{ s.mandate.iban }} (mandato {{ s.mandate.reference }})
      </p>

      <h3>Cuotas</h3>
      <p v-if="!s.payments.length" class="muted">Sin cuotas.</p>
      <table v-else>
        <tbody>
          <tr v-for="p in s.payments" :key="p.id">
            <td>{{ p.concept }}</td>
            <td>{{ eur(p.amountCents) }}</td>
            <td>{{ p.dueDate }}</td>
            <td>
              <span class="badge">{{ p.status }}</span>
            </td>
          </tr>
        </tbody>
      </table>

      <h3>Junta directiva</h3>
      <ul>
        <li v-for="b in s.board" :key="b.name + b.role">{{ b.role }}: {{ b.name }}</li>
      </ul>

      <h3>Documentos</h3>
      <p v-if="!s.documents.length" class="muted">Sin documentos.</p>
      <ul>
        <li v-for="d in s.documents" :key="d.id">
          <a :href="`/api/groups/${s.groupId}/society/documents/${d.id}`">{{ d.title }}</a>
        </li>
      </ul>

      <h3>Comunicados</h3>
      <p v-if="!s.mailings.length" class="muted">Sin comunicados.</p>
      <details v-for="m in s.mailings" :key="m.id">
        <summary>{{ m.subject }}</summary>
        <p style="white-space: pre-wrap">{{ m.body }}</p>
      </details>
    </div>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<any>('/api/me/societies', { headers })
const list = computed<any[]>(() => data.value?.data ?? [])
const eur = (c: number) => (c / 100).toLocaleString('es-ES', { style: 'currency', currency: 'EUR' })
</script>
