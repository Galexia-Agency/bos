<style lang="scss">
.sidebar-buttons {
  display: flex;
  flex-wrap: wrap;
  margin-bottom: 1rem;
  column-gap: 1rem;
  row-gap: .5rem;
  .button {
    display: block;
    color: black
  }
}
</style>

<template>
  <div style="display: contents">
    <ui-hamburger />
    <ui-refresh />
    <nav>
      <nuxt-link to="/">
        <h2>Home</h2>
      </nuxt-link>
      <div class="sidebar-buttons">
        <nuxt-link to="/products" class="button primary">
          Products
        </nuxt-link>
        <button type="button" class="button primary" @click="forms.newClient()">
          New Client
        </button>
      </div>
      <input
        v-model="search"
        type="search"
        placeholder="Search clients..."
        aria-label="Search clients..."
        class="search"
      >
      <template v-for="status in PROJECT_STATUSES" :key="status">
        <ProjectNavLink v-if="data.grouped[status].length > 0" :type="status" :projects="data.grouped[status]" :search="search" />
      </template>
      <template v-if="data.grouped.Other.length > 0">
        <h4 id="other">
          Other
        </h4>
        <nuxt-link
          v-for="client in data.grouped.Other"
          v-show="matches(client.business_name)"
          :key="client.id"
          :to="`/client/${client.business_shortname.toLowerCase()}`"
          class="navLink other">{{ client.business_name }}</nuxt-link>
      </template>
    </nav>
  </div>
</template>

<script setup lang="ts">
import { PROJECT_STATUSES } from '~~/shared/models/options'

const data = useDataStore()
const forms = useForms()
const search = ref('')
const matches = (name: string) => !search.value || name.toLowerCase().startsWith(search.value.toLowerCase())
</script>
