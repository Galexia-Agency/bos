<template>
  <main>
    <section v-for="chart in charts" :key="chart.title" class="span-3">
      <h2 v-html="chart.title" />
      <BarChart :data="chart.data" />
    </section>
  </main>
</template>

<script setup lang="ts">
import type { PandleMonth } from '~~/shared/types'
import { num } from '~/utils/format'

const data = useDataStore()
const labels = computed(() => data.months.map(month => new Date(month.month).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })))
const series = (title: string, color: string, value: (month: PandleMonth) => string) => ({
  title, data: { labels: labels.value, datasets: [{ backgroundColor: color, data: data.months.map(month => num(value(month))) }] }
})
const charts = computed(() => [
  series('Sales Performance', '#2196f3', month => month.sales),
  series('Expenses Performance', '#edc240', month => month.expenses),
  series('Profit &amp; Loss Performance', '#009688', month => month.profit_loss),
  series('Cash Flow', '#9c27b0', month => month.cash_flow)
])
</script>
