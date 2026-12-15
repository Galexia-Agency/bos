<style scoped lang="scss">
  .edit {
    color: var(--primaryColor);
    font-size: 1.25rem
  }
  button.centered {
    display: inline-grid;
    font-size: 1.5rem;
    cursor: pointer;
    place-content: center;
    place-items: center;
    .fa-sort-up {
      margin-top: .4em
    }
    .fa-sort-down {
      margin-top: -.4em
    }
  }
  .project-details {
    display: flex;
    flex-wrap: wrap;
    gap: 1rem;
    align-items: center;
    h2 {
      margin: 0
    }
    .list-container {
      margin-right: 0;
      border: 1px solid transparent;
      transition: border-color .4s;
      &.toggled {
        border: 1px solid black
      }
    }
  }
  .container {
    margin: 2rem 0
  }
  .list-container {
    display: inline-block;
    width: auto;
    color: var(--primaryColor)
  }
  select {
    height: 100%;
    font-size: 16px;
    background: transparent;
    border: none
  }
</style>

<template>
  <div>
    <div class="project-details">
      <button type="button" class="centered" :aria-label="show ? 'Collapse project' : 'Expand project'" @click="toggleVisibility">
        <font-awesome-icon :icon="['fas', show ? 'sort-up' : 'sort-down']" />
      </button>
      <h2>{{ project.name }}</h2>
      <a class="edit" href="javascript:void(0)" aria-label="Edit project" @click="forms.editProject(project)">
        <font-awesome-icon :icon="['fas', 'pen-to-square']" />
      </a>
      <a v-if="project.project_url" class="list-container" :href="project.project_url" target="_blank" rel="noopener">
        <font-awesome-icon :icon="['fas', 'display']" />
        <span>URL</span>
      </a>
      <a v-if="project.project_login_url" class="list-container" :href="project.project_login_url" target="_blank" rel="noopener">
        <font-awesome-icon :icon="['fas', 'right-to-bracket']" />
        <span>Login</span>
      </a>
      <a v-if="project.github_url" class="list-container" :href="project.github_url" target="_blank" rel="noopener">
        <font-awesome-icon :icon="['fab', 'github']" />
        <span>GitHub</span>
      </a>
      <a v-if="project.drive_url" class="list-container" :href="project.drive_url" target="_blank" rel="noopener">
        <font-awesome-icon :icon="['fab', 'google-drive']" />
        <span>Drive</span>
      </a>
      <span v-if="project.hosting === 'Digital Ocean'" class="list-container">
        <font-awesome-icon :icon="['fab', 'digital-ocean']" />
        <span>Digital Ocean</span>
      </span>
      <a v-else-if="project.hosting && validURL(project.hosting)" :href="project.hosting" target="_blank" rel="noopener" class="list-container">
        <font-awesome-icon :icon="['fas', 'cloud']" />
        <span v-text="formatURL(project.hosting)" />
      </a>
      <span v-else-if="project.hosting" class="list-container">
        <font-awesome-icon :icon="['fas', 'cloud']" />
        <span v-text="project.hosting" />
      </span>
      <div v-if="project.php" class="list-container">
        <font-awesome-icon :icon="['fab', 'php']" />
        <span v-text="project.php" />
      </div>
      <div class="list-container">
        <font-awesome-icon :icon="['fas', 'list-check']" />
        <span v-text="project.status" />
      </div>
      <div v-if="project.start_date && !project.ongoing" class="list-container">
        <font-awesome-icon :icon="['fas', 'calendar-days']" />
        <span v-text="daysToStart" />
      </div>
      <div v-if="project.start_date && !project.ongoing" class="list-container">
        <font-awesome-icon :icon="['fas', 'calendar-days']" />
        <span v-text="daysToComplete" />
      </div>
      <div v-if="project.daysWithUs" class="list-container">
        <font-awesome-icon :icon="['fas', 'calendar-days']" />
        <span v-text="daysWithUs" />
      </div>
      <a v-if="client.pandle_id && !project.pandle_id" class="list-container" href="javascript:void(0)" @click="data.addProjectToPandle(project)">
        <font-awesome-icon :icon="['fas', 'calculator']" />
        Add to Pandle
      </a>
      <a v-else-if="project.pandle_id" class="list-container" :href="`https://my.pandle.com/projects/${project.pandle_id}`" target="_blank" rel="noopener">
        <font-awesome-icon :icon="['fas', 'calculator']" />
        View in Pandle
      </a>
      <button v-if="project.pandle_id" class="list-container" type="button" @click="moneyOpen = true">
        <font-awesome-icon :icon="['fas', 'chart-simple']" />
        View Monthly Monetary Accounts
      </button>
      <div class="list-container">
        <font-awesome-icon :icon="['fas', 'trash-can']" />
        <ui-toggle v-model="showArchived" label="Show Deleted Items" :class="{ toggled: showArchived }" />
      </div>
    </div>
    <BoardView v-show="show" :project-id="project.id" :show-archived="showArchived" />
    <ui-modal :active="moneyOpen" @close="moneyOpen = false">
      <ProjectMoney v-if="moneyOpen" :project="project" />
    </ui-modal>
  </div>
</template>

<script setup lang="ts">
import type { ClientView } from '~/utils/derive'
import { formatURL, validURL } from '~/utils/url'

const props = defineProps<{ projectId: number, client: ClientView }>()
const data = useDataStore()
const forms = useForms()
const show = ref(true)
const showArchived = ref(false)
const moneyOpen = ref(false)

const project = computed(() => data.projectById.get(props.projectId)!)
const storageKey = computed(() => `${project.value.client_name}_${project.value.name}_visibility`)

onMounted(() => {
  const saved = localStorage.getItem(storageKey.value)
  if (saved !== null) show.value = JSON.parse(saved) as boolean
})

function toggleVisibility() {
  show.value = !show.value
  localStorage.setItem(storageKey.value, String(show.value))
}

const plural = (count: number | string, singular: string, many: string) => String(count) === '1' ? `${count} ${singular}` : `${count} ${many}`
const daysToStart = computed(() => {
  if (!project.value.enquiry_date) return ''
  const days = project.value.daysToStart

  return project.value.start_date ? `Project took ${plural(days, 'day', 'days')} to start` : `Project has been a lead for ${plural(days, 'day', 'days')}`
})
const daysToComplete = computed(() => {
  if (project.value.ongoing) return ''
  const days = project.value.daysToComplete

  return project.value.completion_date ? `Project took ${plural(days, 'day', 'days')} to complete` : `Project has taken ${plural(days, 'day', 'days')}`
})
const daysWithUs = computed(() => `Project has been with us for ${plural(project.value.daysWithUs, 'day', 'days')}`)
</script>
