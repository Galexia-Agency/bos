<template>
  <main v-if="rows.length > 0">
    <section class="span-2">
      <h2>Project Timelines</h2>
      <table>
        <thead>
          <tr>
            <th @click="toggle('name')">
              Project
            </th>
            <th @click="toggle('enquiry')">
              Date of project enquiry
            </th>
            <th @click="toggle('start')">
              Days from date of enquiry to project kick-off
            </th>
            <th @click="toggle('complete')">
              Days from project kick-off to publication
            </th>
            <th @click="toggle('withUs')">
              This project has been with us for x days
            </th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="project in sorted" :key="project.id">
            <td>
              <nuxt-link :to="project.link" style="color: black">{{ `${project.client_name} - ${project.name}` }}</nuxt-link>
            </td>
            <td v-text="humanReadableDate(project.enquiry_date!)" />
            <td v-text="project.daysToStart" />
            <td v-text="project.daysToComplete || '-'" />
            <td v-text="project.daysWithUs || '-'" />
          </tr>
        </tbody>
      </table>
    </section>
  </main>
</template>

<script setup lang="ts">
import { humanReadableDate } from '~/utils/dates'

const data = useDataStore()
const rows = computed(() => data.projectViews.filter(project => project.enquiry_date && project.start_date))
const { sorted, toggle } = useSortable(rows, {
  name: { value: project => project.client_name, text: true },
  enquiry: { value: project => new Date(project.enquiry_date!).getTime() },
  start: { value: project => project.daysToStart },
  complete: { value: project => Number.parseInt(String(project.daysToComplete)) || 0 },
  withUs: { value: project => project.daysWithUs }
})
</script>
