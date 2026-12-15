<template>
  <main>
    <section>
      <h2>Money Breakdown</h2>
      <table>
        <tbody>
          <tr>
            <td>Date of Incorporation</td>
            <td v-text="data.incorporation ? humanReadableDate(data.incorporation) : '-'" />
          </tr>
          <template v-for="year in years" :key="year.label">
            <tr class="divider" />
            <tr>
              <td>{{ year.label }} Revenue</td>
              <td v-text="pounds(year.revenue)" />
            </tr>
            <tr>
              <td>{{ year.label }} Expenses</td>
              <td v-text="pounds(-year.expenses)" />
            </tr>
            <tr>
              <td>{{ year.label }} Net Profit</td>
              <td v-text="pounds(year.netProfit)" />
            </tr>
            <tr>
              <td>{{ year.label }} Net Profit Margin</td>
              <td v-text="`${grouped(year.netProfitMargin)}%`" />
            </tr>
          </template>
          <tr class="divider" />
          <tr>
            <td>All Time Revenue</td>
            <td v-text="pounds(revenue)" />
          </tr>
          <tr>
            <td>All Time Expenses</td>
            <td v-text="pounds(-expenses)" />
          </tr>
          <tr>
            <td>All Time Net Profit</td>
            <td v-text="pounds(revenue - expenses)" />
          </tr>
          <tr>
            <td>All Time Net Profit Margin</td>
            <td v-text="`${grouped(revenue ? ((revenue - expenses) / revenue) * 100 : 0)}%`" />
          </tr>
        </tbody>
      </table>
    </section>
    <ClientCompletion />
  </main>
</template>

<script setup lang="ts">
import { grouped, num, pounds } from '~/utils/format'
import { humanReadableDate } from '~/utils/dates'
import { buildYearlyAccounts } from '~/utils/yearlyAccounts'

const data = useDataStore()
// Everything before the business used Pandle is recorded on each project; Pandle supplies the months since.
const revenue = computed(() => data.projects.reduce((sum, project) => sum + num(project.bb_revenue), 0) + data.months.reduce((sum, month) => sum + num(month.sales), 0))
const expenses = computed(() => data.projects.reduce((sum, project) => sum + num(project.bb_expenses), 0) + data.months.reduce((sum, month) => sum + num(month.expenses), 0))
const years = computed(() => data.incorporation ? buildYearlyAccounts(data.months, data.incorporation) : [])
</script>
