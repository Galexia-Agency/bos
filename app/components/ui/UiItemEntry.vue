<style lang="scss">
  .ui-item-entry {
    margin: 5px
  }
</style>

<template>
  <form class="ui-item-entry field has-addons" @submit.prevent="send(false)">
    <div class="control is-expanded">
      <input
        v-model="input"
        class="input"
        :placeholder="placeholder"
        @paste="pasteMultiple"
      >
    </div>
    <div v-if="icon" class="control">
      <button type="button" class="button is-primary" :disabled="input.length === 0" @click.prevent="send(true)">
        <span class="icon is-small">
          <font-awesome-icon :icon="['fas', icon]" />
        </span>
      </button>
    </div>
  </form>
</template>

<script setup lang="ts">
export interface EntryEvent { id: string | number | null, text: string, more: boolean }

const props = withDefaults(defineProps<{ listId?: string | number | null, placeholder?: string, icon?: string }>(), { listId: null, icon: 'angle-right', placeholder: undefined })
const emit = defineEmits<{ enter: [entry: EntryEvent] }>()
const input = ref('')

function send(more: boolean) {
  if (!input.value) return
  emit('enter', { id: props.listId, text: input.value, more })
  input.value = ''
}

/** Pasting several lines adds one entry per line. */
function pasteMultiple(event: ClipboardEvent) {
  const text = event.clipboardData?.getData('text') ?? ''
  if (!text.includes('\n')) return
  event.preventDefault()
  for (const line of text.split('\n').map(part => part.trim()).filter(Boolean)) emit('enter', { id: props.listId, text: line, more: false })
}
</script>
