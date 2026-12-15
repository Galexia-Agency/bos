<template>
  <section v-if="rows.length > 0">
    <h2>Project PHP Versions</h2>
    <table>
      <tbody>
        <tr v-for="project in rows" :key="project.id">
          <td>
            <nuxt-link :to="project.link" style="color: black">{{ `${project.client_name} - ${project.name}` }}</nuxt-link>
          </td>
          <td v-text="project.php" />
        </tr>
      </tbody>
    </table>
  </section>
</template>

<script setup lang="ts">
const data = useDataStore()
const rows = computed(() => data.projectViews.filter(project => project.php && project.status !== 'Completed' && project.status !== 'Cancelled'))
</script>
