<template>
  <ui-modal :active="!!ui.error" @close="ui.error = null">
    <div class="error">
      <h1>Uh oh! An error has occurred</h1>
      <h2>{{ ui.error?.message }}</h2>
      <template v-if="ui.error?.data">
        <p>Please copy the below information so as to not lose your changes</p>
        <textarea :value="JSON.stringify(ui.error.data)" rows="10" readonly />
      </template>
    </div>
  </ui-modal>
</template>

<script setup lang="ts">
const ui = useUiStore()
</script>
