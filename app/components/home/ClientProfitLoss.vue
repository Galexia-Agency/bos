<template>
  <main v-if="rows.length > 0">
    <section class="span-2">
      <h2>Clients Profit / Loss performance</h2>
      <table>
        <thead>
          <tr>
            <th @click="toggle('name')">
              Client
            </th>
            <th @click="toggle('revenue')">
              Revenue
            </th>
            <th @click="toggle('expenses')">
              Expenses
            </th>
            <th @click="toggle('profit')">
              Net Profit
            </th>
            <th @click="toggle('margin')">
              Profit Margin
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="client in sorted" :key="client.id">
            <td>
              <nuxt-link :to="`/client/${client.business_shortname.toLowerCase()}`" style="color: black">{{ client.business_name }}</nuxt-link>
            </td>
            <td v-text="pounds(client.revenue, false)" />
            <td v-text="pounds(-Math.abs(client.expenses), false)" />
            <td v-text="pounds(client.profit, false)" />
            <td v-text="client.profit_margin > 0 && client.profit_margin <= 100 ? `${client.profit_margin.toFixed(2)}%` : '-'" />
          </tr>
        </tbody>
      </table>
    </section>
  </main>
</template>

<script setup lang="ts">
import { pounds } from '~/utils/format'

const data = useDataStore()
const rows = computed(() => data.clientViews.filter(client => client.profit))
const { sorted, toggle } = useSortable(rows, {
  name: { value: client => client.business_name, text: true },
  revenue: { value: client => client.revenue },
  expenses: { value: client => client.expenses },
  profit: { value: client => client.profit },
  margin: { value: client => client.profit_margin }
})
</script>
