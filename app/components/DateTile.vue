<template>
  <time
    :datetime="date"
    :class="['date-tile', type && type !== 'practice' && `date-tile--${type}`]"
  >
    <span class="date-tile__month">{{ p.month }}</span>
    <span class="date-tile__day">{{ p.day }}</span>
    <span class="date-tile__wd">{{ p.weekday }}</span>
  </time>
</template>

<script setup lang="ts">
const props = defineProps<{ date: string; type?: string }>()
const p = computed(() => dateParts(props.date))
</script>
