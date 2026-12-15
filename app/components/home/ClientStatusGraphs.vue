<template>
  <main>
    <section class="chart">
      <h2>Projects Status</h2>
      <PieChart :data="projectStatus" />
    </section>
    <section v-if="data.clients.length > 0" class="chart">
      <h2>Source of Clients</h2>
      <PieChart :data="clientSource" />
    </section>
    <section v-if="data.projects.length > 0" class="chart">
      <h2>Hosting Locations</h2>
      <PieChart :data="hosting" />
    </section>
  </main>
</template>

<script setup lang="ts">
import type { ProjectView } from '~/utils/derive'

const data = useDataStore()

/** How many different clients have a project in these groups. */
const clientsIn = (...groups: ProjectView[][]) => new Set(groups.flat().map(project => project.client_id)).size

const projectStatus = computed(() => {
  const group = data.grouped
  return {
    labels: ['Leads', 'Development', 'On-Going', 'Paused'],
    datasets: [{
      backgroundColor: ['#41B883', '#E46651', '#00D8FF', '#FFA500'],
      data: [clientsIn(group['Hot Lead'], group['Cold Lead']), clientsIn(group.Development), clientsIn(group['On-Going']), clientsIn(group.Paused)]
    }]
  }
})

const counts = (values: (string | null)[], only?: string[]) => {
  const result = new Map<string, number>()
  for (const value of values) {
    if (!value || (only && !only.includes(value))) continue
    result.set(value, (result.get(value) ?? 0) + 1)
  }

  return result
}

const clientSource = computed(() => {
  const sources = counts(data.clients.map(client => client.source))

  return {
    labels: [...sources.keys()],
    datasets: [{ backgroundColor: ['#41B883', '#E46651', '#00D8FF', '#0080FF', '#FFA500', '#EDC240', '#FA0B0C', '#FFC0CB', '#404040'], data: [...sources.values()] }]
  }
})

const hosting = computed(() => {
  const places = counts(data.projects.map(project => project.hosting), ['Digital Ocean', 'Netlify', 'Cloudflare Workers'])

  return { labels: [...places.keys()], datasets: [{ backgroundColor: ['#0080FF', '#00AD9F', '#F6821F'], data: [...places.values()] }] }
})
</script>
