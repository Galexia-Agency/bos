<style scoped>
  .error {
    align-content: center;
    min-height: 600px;
    text-align: center
  }
  .error h1 {
    margin-top: 5rem;
    font-size: 2.25rem;
    font-size: clamp(1.75rem, 1vw + 1rem, 3rem)
  }
</style>

<template>
  <div class="error">
    <h1 v-if="error.statusCode === 404">
      404 - Page not found
    </h1>
    <template v-else>
      <h1>{{ error.statusCode }} - An error occurred</h1>
      <p>{{ error.message }}</p>
    </template>
    <NuxtLink to="/" @click="clearError()">
      Back to the home page
    </NuxtLink>
  </div>
</template>

<script setup lang="ts">
import type { NuxtError } from '#app'

defineProps<{ error: NuxtError }>()
</script>
