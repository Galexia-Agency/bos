<style lang="scss">
  .home-card-container {
    display: block;
    margin-bottom: 1rem;
    cursor: pointer;
    .card {
      display: block;
      margin: 0;
      // stylelint-disable-next-line declaration-no-important
      cursor: pointer!important
    }
  }
  .card-count {
    font-size: .75em
  }
  .toggle-container {
    width: 100%
  }
</style>

<template>
  <main v-if="data.overdue.length > 0 || data.upcoming.length > 0">
    <div class="toggle-container">
      Show in house tasks
      <ui-toggle v-model="showInHouse" label="Show In House Items" :class="{ toggled: showInHouse }" />
    </div>
    <section v-for="group in groups" v-show="group.items.length > 0" :key="group.title">
      <h2>
        {{ group.title }}
        <span class="card-count">({{ count(group.items) }} tasks total)</span>
      </h2>
      <section class="list-container">
        <template v-for="(item, index) in group.items" :key="item.card.id">
          <nuxt-link v-if="showInHouse || item.project.status !== 'In House'" :to="item.project.link" class="home-card-container">
            <h6 v-if="index === 0 || !sameProject(group.items[index - 1]!, item)" v-text="`${item.project.client_name} - ${item.project.name}`" />
            <CardTile :card="item.card" :icons="false" />
          </nuxt-link>
        </template>
      </section>
    </section>
    <ProjectPhp />
  </main>
</template>

<script setup lang="ts">
import type { Todo } from '~/utils/derive'

const data = useDataStore()
const showInHouse = ref(true)

onMounted(() => {
  const saved = localStorage.getItem('inHouseTasks_visibility')
  if (saved !== null) showInHouse.value = JSON.parse(saved) as boolean
})
watch(showInHouse, value => localStorage.setItem('inHouseTasks_visibility', String(value)))

const groups = computed(() => [{ title: 'Overdue', items: data.overdue }, { title: 'To Do', items: data.upcoming }])
const sameProject = (a: Todo, b: Todo) => a.project.id === b.project.id
const hidden = (items: Todo[]) => items.filter(item => item.project.status !== 'In House').length
const count = (items: Todo[]) => showInHouse.value || hidden(items) === items.length ? items.length : `${hidden(items)}/${items.length}`
</script>
