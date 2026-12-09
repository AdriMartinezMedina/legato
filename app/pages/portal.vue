<template>
  <div class="page">
    <PageHeader
      title="Mi sociedad"
      subtitle="Tus cuotas, la junta y los documentos de tu sociedad musical."
    />

    <EmptyState
      v-if="!list.length"
      icon="landmark"
      title="Todavía no estás vinculado como socio"
      text="Pide a la junta de tu sociedad que enlace tu cuenta con tu ficha de socio."
    />

    <article v-for="s in list" :key="s.id" class="stack-lg portal">
      <section class="card stack">
        <div class="row between">
          <div class="stack-sm" style="gap: 2px">
            <h2 class="display portal__name">{{ s.groupName }}</h2>
            <p class="muted">{{ s.fullName }}</p>
          </div>
          <StatusBadge kind="societyMember" :value="s.status" dot />
        </div>
        <p
          :class="['notice', s.upToDate ? 'notice--success' : 'notice--danger']"
          :role="s.upToDate ? undefined : 'alert'"
        >
          <AppIcon :name="s.upToDate ? 'check' : 'alert'" />{{
            s.upToDate ? 'Estás al corriente de pago.' : 'Tienes cuotas pendientes vencidas.'
          }}
        </p>
        <dl class="facts">
          <div v-if="s.plan">
            <dt>Cuota</dt>
            <dd>
              {{ s.plan.name }} · <span class="num">{{ eur(s.plan.amountCents) }}</span>
            </dd>
          </div>
          <div v-if="s.mandate">
            <dt>Domiciliación</dt>
            <dd>
              <code>{{ s.mandate.iban }}</code>
              <span class="muted"> · mandato {{ s.mandate.reference }}</span>
            </dd>
          </div>
        </dl>
      </section>

      <section class="stack-sm">
        <h3>Cuotas</h3>
        <div v-if="s.payments.length" class="table-wrap">
          <table class="rtable">
            <thead>
              <tr>
                <th>Concepto</th>
                <th class="n">Importe</th>
                <th>Vencimiento</th>
                <th>Estado</th>
              </tr>
            </thead>
            <tbody>
              <tr v-for="p in s.payments" :key="p.id">
                <td class="primary-cell">{{ p.concept }}</td>
                <td class="n" data-label="Importe">{{ eur(p.amountCents) }}</td>
                <td data-label="Vencimiento">{{ fmtDay(p.dueDate) }}</td>
                <td data-label="Estado"><StatusBadge kind="societyPayment" :value="p.status" /></td>
              </tr>
            </tbody>
          </table>
        </div>
        <p v-else class="muted">Sin cuotas.</p>
      </section>

      <div class="grid-2">
        <section class="card stack-sm">
          <h3>Junta directiva</h3>
          <ul v-if="s.board.length" class="plain">
            <li v-for="b in s.board" :key="b.name + b.role" class="row">
              <span class="avatar avatar--sm" style="background: var(--ink-muted)">{{
                initials(b.name)
              }}</span>
              <span class="grow">{{ b.name }}</span>
              <span class="muted">{{ b.role }}</span>
            </li>
          </ul>
          <p v-else class="muted">Sin junta publicada.</p>
        </section>
        <section class="card stack-sm">
          <h3>Documentos</h3>
          <ul v-if="s.documents.length" class="plain">
            <li v-for="d in s.documents" :key="d.id">
              <a :href="`/api/groups/${s.groupId}/society/documents/${d.id}`" class="row"
                ><AppIcon name="file" :size="18" />{{ d.title }}</a
              >
            </li>
          </ul>
          <p v-else class="muted">Sin documentos.</p>
        </section>
      </div>

      <section class="stack-sm">
        <h3>Comunicados</h3>
        <div v-if="s.mailings.length" class="rows">
          <details v-for="m in s.mailings" :key="m.id" class="mailing">
            <summary>
              <AppIcon name="mail" :size="18" /><span class="grow">{{ m.subject }}</span
              ><AppIcon name="chevron_down" :size="18" class="chev" />
            </summary>
            <p class="pre">{{ m.body }}</p>
          </details>
        </div>
        <p v-else class="muted">Sin comunicados.</p>
      </section>
    </article>
  </div>
</template>

<script setup lang="ts">
const headers = useRequestHeaders(['cookie'])
const { data } = await useFetch<Api<MySociety[]>>('/api/me/societies', { headers })
const list = computed(() => data.value?.data ?? [])
</script>

<style scoped>
.portal + .portal {
  padding-top: var(--space-6);
  border-top: 1px solid var(--line);
}
.portal__name {
  font-size: 22px;
  line-height: 28px;
  font-weight: 600;
}
.facts {
  display: grid;
  gap: var(--space-3);
  margin: 0;
}
@media (min-width: 640px) {
  .facts {
    grid-template-columns: 1fr 1fr;
  }
}
.facts dt {
  font-size: 13px;
  color: var(--ink-muted);
}
.facts dd {
  margin: 0;
}
.plain {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: var(--space-2);
}
.mailing {
  border-top: 1px solid var(--line);
}
.mailing:first-child {
  border-top: 0;
}
.mailing summary {
  display: flex;
  gap: var(--space-3);
  align-items: center;
  min-height: 52px;
  padding: 0 var(--space-4);
  cursor: pointer;
  list-style: none;
  font-weight: 600;
}
.mailing summary::-webkit-details-marker {
  display: none;
}
.mailing[open] .chev {
  transform: rotate(180deg);
}
.mailing p {
  padding: 0 var(--space-4) var(--space-4);
  color: var(--ink-muted);
}
</style>
