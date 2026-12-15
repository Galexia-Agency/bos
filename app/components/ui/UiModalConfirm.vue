<style scoped>
  p {
    margin-bottom: 1em
  }
  .control {
    display: inline
  }
</style>

<template>
  <ui-modal :active="!!ui.confirmation" :cancellable="false">
    <div class="query-form card">
      <form class="card-content" @submit.prevent="ui.confirmation?.resolve(true)">
        <p v-text="ui.confirmation?.text" />
        <ui-button autofocus style-type="primary" type="submit">
          Yes
        </ui-button>
        <ui-button style-type="text" @click="ui.confirmation?.resolve(false)">
          No
        </ui-button>
      </form>
    </div>
  </ui-modal>
</template>

<script setup lang="ts">
const ui = useUiStore()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') ui.confirmation?.resolve(false)
}

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>
