<style scoped lang="scss">
  .card-modal-buttons-container {
    /* stylelint-disable-next-line declaration-no-important */
    flex-direction: initial!important;
    justify-content: space-between;
    > div {
      display: flex;
      gap: .75rem
    }
  }
</style>

<template>
  <ui-modal :active="!!draft" @close="$emit('cancel')">
    <form v-if="draft" class="query-form card" @submit.prevent="submit">
      <div class="card-content">
        <ui-input v-model="title" name="title" label="Title" autofocus required />
        <EditorField v-if="title" v-model="description" label="Description" />
        <ui-input v-model="dueDate" name="date" type="date" label="Date" />
        <div v-if="draft.card" class="field last-updated">
          Last updated at <strong>{{ updated.toLocaleTimeString('en-GB') }}</strong> on <strong>{{ updated.toLocaleDateString('en-GB') }}</strong>
        </div>
        <div class="field is-grouped card-modal-buttons-container">
          <ui-button v-if="draft.card" style-type="archive" @click="$emit('archive', draft.card)">
            Archive
          </ui-button>
          <div>
            <ui-button style-type="text" @click="$emit('cancel')">
              Cancel
            </ui-button>
            <ui-button type="submit" style-type="primary">
              {{ draft.card ? 'Update' : 'Add' }}
            </ui-button>
          </div>
        </div>
      </div>
    </form>
  </ui-modal>
</template>

<script setup lang="ts">
import type { Card } from '~~/shared/types'

export interface CardDraft { listId: string, title: string, card?: Card }

const props = defineProps<{ draft: CardDraft | null }>()
const emit = defineEmits<{ cancel: [], archive: [card: Card], submit: [values: { title: string, description: string | null, due_date: string | null }] }>()

const title = ref('')
const description = ref<string | null>('')
const dueDate = ref<string | null>('')
const updated = computed(() => new Date(`${(props.draft?.card?.updated_at ?? '').replace(' ', 'T')}Z`))

// Fill the form each time it opens, from the card or from what was typed in the quick-add box.
watch(() => props.draft, draft => {
  if (!draft) return
  title.value = draft.card?.title ?? draft.title
  description.value = draft.card?.description ?? ''
  dueDate.value = draft.card?.due_date ?? ''
}, { immediate: true })

function submit() {
  emit('submit', { title: title.value.trim(), description: description.value, due_date: dueDate.value || null })
}
</script>
