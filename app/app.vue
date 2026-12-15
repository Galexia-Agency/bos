<template>
  <div>
    <NuxtLayout>
      <NuxtPage />
    </NuxtLayout>
    <div v-if="!data.loaded && failure" class="error">
      <h1>BOS could not load</h1>
      <p>{{ failure }}</p>
      <button type="button" class="button primary" @click="reload">
        Try again
      </button>
    </div>
  </div>
</template>

<script setup lang="ts">
const data = useDataStore()
const failure = ref('')
const reload = () => location.reload()

onMounted(async () => {
  try {
    await data.load()
    startRealtime()
  } catch (error) {
    failure.value = describe(error)
  }
})
</script>
