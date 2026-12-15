<template>
  <div class="query-form card">
    <div class="card-content">
      <h2>{{ project.name }}: monthly accounts</h2>
      <p v-if="loading">
        Loading...
      </p>
      <p v-else-if="failed" v-text="failed" />
      <p v-else-if="months.length === 0">
        There are no Pandle transactions for this project yet.
      </p>
      <template v-else>
        <BarChart :data="chart" legend />
        <table>
          <thead>
            <tr>
              <th>Month</th>
              <th>Income</th>
              <th>Expenses</th>
              <th>Net</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="month in months" :key="month.month">
              <td v-text="label(month.month)" />
              <td v-text="pounds(month.income)" />
              <td v-text="pounds(-month.expenses)" />
              <td v-text="pounds(month.net)" />
            </tr>
            <tr class="divider" />
            <tr>
              <td><strong>Total</strong></td>
              <td v-text="pounds(total.income)" />
              <td v-text="pounds(-total.expenses)" />
              <td v-text="pounds(total.net)" />
            </tr>
          </tbody>
        </table>
      </template>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Project } from '~~/shared/types'
import { pounds } from '~/utils/format'
import { monthlyLedger, type LedgerMonth } from '~/utils/ledger'

const props = defineProps<{ project: Project }>()
const data = useDataStore()
const loading = ref(true)
const failed = ref('')
const months = ref<LedgerMonth[]>([])

// The ledger is only fetched when this opens.
onMounted(async () => {
  try {
    months.value = monthlyLedger(await data.transactions(props.project.id))
  } catch (error) {
    failed.value = describe(error)
  } finally {
    loading.value = false
  }
})

const label = (month: string) => new Date(`${month}-01`).toLocaleDateString(undefined, { year: 'numeric', month: 'long' })
const total = computed(() => months.value.reduce((sum, month) => ({ income: sum.income + month.income, expenses: sum.expenses + month.expenses, net: sum.net + month.net }), { income: 0, expenses: 0, net: 0 }))
const chart = computed(() => ({
  labels: months.value.map(month => new Date(`${month.month}-01`).toLocaleDateString(undefined, { year: 'numeric', month: 'short' })),
  datasets: [
    { label: 'Income', backgroundColor: '#2196f3', data: months.value.map(month => month.income) },
    { label: 'Expenses', backgroundColor: '#edc240', data: months.value.map(month => month.expenses) },
    { label: 'Net', backgroundColor: '#009688', data: months.value.map(month => month.net) }
  ]
}))
</script>
