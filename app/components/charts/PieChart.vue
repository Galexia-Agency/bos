<template>
  <Doughnut :data="data" />
</template>

<script setup lang="ts">
import type { ChartData } from 'chart.js'
import { Doughnut } from 'vue-chartjs'

defineProps<{ data: ChartData<'doughnut'> }>()
</script>
