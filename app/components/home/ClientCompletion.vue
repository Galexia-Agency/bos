<template>
  <section>
    <h2>Clients with a completion</h2>
    <table>
      <tbody>
        <tr>
          <td>Completion Total</td>
          <td v-text="pounds(total)" />
        </tr>
        <tr class="divider" />
        <tr v-for="client in withCompletion" :key="client.id">
          <td>
            <nuxt-link :to="`/client/${client.business_shortname.toLowerCase()}`" style="color: black">{{ client.business_name }}</nuxt-link>
          </td>
          <td v-text="pounds(client.completion_amount)" />
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
import { pounds } from '~/utils/format'

const data = useDataStore()
const withCompletion = computed(() => data.clientViews.filter(client => client.completion_amount))
const total = computed(() => data.clientViews.reduce((sum, client) => sum + client.completion_amount, 0))
</script>
