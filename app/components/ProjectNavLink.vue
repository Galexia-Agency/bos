<style scoped lang="scss">
  .contentWrapper h4 {
    margin-top: .5rem;
    margin-bottom: .25em;
    text-decoration: underline
  }
  .navLink {
    display: block;
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
    &.blossomTreePhoto {
      color: #D485C4
    }
  }
</style>

<template>
  <div>
    <h4 v-text="type" />
    <nuxt-link
      v-for="client in clients"
      v-show="matches(client.business_name)"
      :key="`${client.business_shortname}_${type}`"
      :to="`/client/${client.business_shortname.toLowerCase()}`"
      class="navLink">{{ client.business_name }}</nuxt-link>
  </div>
</template>

<script setup lang="ts">
import type { ProjectView } from '~/utils/derive'

const props = defineProps<{ type: string, projects: ProjectView[], search: string }>()
const data = useDataStore()

// One link per client, in the order their first project appears.
const clients = computed(() => [...new Set(props.projects.map(project => project.client_id))]
  .map(id => data.clientById.get(id))
  .filter(client => !!client))
const matches = (name: string) => !props.search || name.toLowerCase().startsWith(props.search.toLowerCase())
</script>
