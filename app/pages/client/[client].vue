<style scoped lang="scss">
  .list-container {
    display: inline-block;
    width: auto
  }
  .container {
    margin: 2rem 0
  }
  svg {
    color: var(--primaryColor)
  }
  .client {
    position: relative;
    height: 100vh;
    overflow-y: scroll;
    &.blossomTreePhoto {
      --primaryColor: #D485C4
    }
  }
  .fixed {
    position: sticky;
    left: 0
  }
  .about_the_business {
    max-width: 1000px;
    margin-bottom: 2em;
    white-space: break-spaces
  }
  .monies {
    display: flex;
    flex-wrap: wrap;
    gap: 1em
  }
</style>

<template>
  <main v-if="client" class="client">
    <div class="fixed">
      <h1>
        {{ client.business_name }}
        <a href="javascript:void(0)" @click="forms.editClient(client)">
          <font-awesome-icon :icon="['fas', 'pen-to-square']" />
        </a>
      </h1>
      <p v-if="client.about" class="about_the_business" v-text="client.about" />
      <div class="monies">
        <h2 v-text="`Total Revenue: ${pounds(client.revenue)}`" />
        <h2 v-text="`Total Expenses: ${pounds(client.expenses)}`" />
        <h2 v-text="`Total Net Profit: ${pounds(client.profit)}`" />
        <h2 v-text="`Completion Total: ${pounds(client.completion_amount)}`" />
      </div>
      <button v-if="!client.pandle_id" class="button primary" type="button" @click="data.addClientToPandle(client)">
        Add to Pandle
      </button>
      <div class="contact container">
        <button v-for="contact in contacts" :key="contact.id" type="button" class="list-container" @click="shown = contact">
          <font-awesome-icon :icon="['fas', 'address-card']" />
          <span v-text="contact.f_name" />
        </button>
        <button type="button" class="list-container" @click="forms.newContact(client.id)">
          <font-awesome-icon :icon="['fas', 'plus']" />
          <span>New Contact</span>
        </button>
      </div>
    </div>
    <ProjectSection v-for="project in projects" :id="safeURL(project.name)" :key="project.id" :project-id="project.id" :client="client" class="project container" />
    <ui-modal :active="!!shown" @close="shown = null">
      <ContactCard v-if="shown" :contact="shown" @edit="edit" />
    </ui-modal>
    <div class="fixed">
      <button type="button" class="button primary" @click="forms.newProject(client.id)">
        New Project
      </button>
    </div>
  </main>
</template>

<script setup lang="ts">
import type { Contact } from '~~/shared/types'
import { safeURL } from '~~/shared/slug'
import { pounds } from '~/utils/format'

const data = useDataStore()
const forms = useForms()
const route = useRoute()
const shown = ref<Contact | null>(null)

const client = computed(() => data.clientByShortname.get(String(route.params.client).toLowerCase()))
const contacts = computed(() => client.value ? data.contactsByClient.get(client.value.id) ?? [] : [])
const projects = computed(() => data.projectViews.filter(project => project.client_id === client.value?.id))
// The open contact follows live edits, and closes if it is deleted elsewhere.
watch(contacts, list => { if (shown.value) shown.value = list.find(contact => contact.id === shown.value!.id) ?? null })

if (!client.value && data.loaded) throw createError({ statusCode: 404, statusMessage: 'Client not found', fatal: true })
useHead({ title: () => client.value?.business_name })

function edit(contact: Contact) {
  shown.value = null
  void forms.editContact(contact)
}

onMounted(async () => {
  await nextTick()
  if (route.hash) document.querySelector(route.hash)?.scrollIntoView()
})
</script>
