<style scoped>
.chart-box {
  position: relative;
  height: 300px;
}
</style>

<template>
  <div class="chart-box">
    <Bar :data="data" :options="options" />
  </div>
</template>

<script setup lang="ts">
import type { ChartData, ChartOptions } from 'chart.js'
import { Bar } from 'vue-chartjs'
import { pounds } from '~/utils/format'

const props = defineProps<{ data: ChartData<'bar'>, legend?: boolean }>()

const options = computed<ChartOptions<'bar'>>(() => ({
  maintainAspectRatio: false,
  scales: { y: { beginAtZero: true, ticks: { stepSize: 250 } } },
  plugins: {
    legend: { display: !!props.legend },
    tooltip: { callbacks: { label: context => pounds(Number(context.parsed.y)) } }
  }
}))
</script>
