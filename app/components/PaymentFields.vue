<template>
  <div class="stack">
    <div class="seg seg--block" role="group" aria-label="Tipo de movimiento">
      <button
        type="button"
        :aria-pressed="model.type === 'expense'"
        @click="model = { ...model, type: 'expense' }"
      >
        Gasto
      </button>
      <button
        type="button"
        :aria-pressed="model.type === 'income'"
        @click="model = { ...model, type: 'income' }"
      >
        Ingreso
      </button>
    </div>
    <div class="field">
      <label :for="`${uid}-concept`">Concepto</label>
      <input
        :id="`${uid}-concept`"
        :value="model.concept"
        required
        @input="model = { ...model, concept: ($event.target as HTMLInputElement).value }"
      />
    </div>
    <div class="field">
      <label :for="`${uid}-amount`">Importe (€)</label>
      <input
        :id="`${uid}-amount`"
        :value="model.amount || ''"
        type="number"
        step="0.01"
        min="0.01"
        inputmode="decimal"
        required
        @input="model = { ...model, amount: Number(($event.target as HTMLInputElement).value) }"
      />
    </div>
    <div class="field">
      <label :for="`${uid}-member`">Músico <span class="muted">(opcional)</span></label>
      <select
        :id="`${uid}-member`"
        :value="model.membershipId"
        @change="model = { ...model, membershipId: ($event.target as HTMLSelectElement).value }"
      >
        <option value="">—</option>
        <option v-for="m in members" :key="m.id" :value="m.id">{{ m.displayName }}</option>
      </select>
    </div>
  </div>
</template>

<script setup lang="ts">
defineProps<{ members: GroupMember[] }>()
const model = defineModel<{ type: string; concept: string; amount: number; membershipId: string }>({
  required: true,
})
const uid = useId()
</script>
