<template>
  <section class="list-container" :data-id="list.id" :class="{ archived: !!list.archived }">
    <div class="list-header">
      <font-awesome-icon v-if="!list.archived" :icon="['fas', 'grip']" class="list-drag-handle" />
      <input class="list-title" :value="list.title" aria-label="List title" @blur="rename">
      <font-awesome-icon v-if="!list.archived" :icon="['fas', 'box-archive']" class="list-delete" @click="data.archiveList(list)" />
      <template v-else>
        <font-awesome-icon :icon="['fas', 'box-archive']" class="list-delete" @click="data.unarchiveList(list)" />
        <font-awesome-icon :icon="['fas', 'trash-can']" class="list-delete" @click="data.removeList(list)" />
      </template>
    </div>
    <VueDraggable
      v-model="items"
      group="cards"
      class="list-cards"
      :force-fallback="true"
      fallback-class="card-ghost"
      ghost-class="card-placeholder"
      :fallback-tolerance="3"
      :delay="150"
      :delay-on-touch-only="true"
      :animation="100"
      :disabled="!!list.archived"
      filter=".icon"
      :prevent-on-filter="false"
      @start="dragged(true)"
      @end="dragged(false)"
      @add="moved"
      @update="moved"
    >
      <CardTile
        v-for="card in items"
        v-show="!card.archived || showArchived"
        :key="card.id"
        :card="card"
        @edit="$emit('edit', $event)"
        @archive="data.archiveCard"
        @unarchive="data.unarchiveCard"
        @remove="data.removeCard"
      />
    </VueDraggable>
    <div class="item-entry">
      <ui-item-entry :list-id="list.id" placeholder="Add an item" icon="ellipsis" @enter="add" />
    </div>
  </section>
</template>

<script setup lang="ts">
import { VueDraggable, type SortableEvent } from 'vue-draggable-plus'
import type { Card, List } from '~~/shared/types'
import type { EntryEvent } from '~/components/ui/UiItemEntry.vue'

const props = defineProps<{ list: List, cards: Card[], showArchived: boolean }>()
const emit = defineEmits<{ edit: [card: Card], add: [entry: { listId: string, title: string }], dragging: [on: boolean] }>()

/** A short buzz when a card is picked up or dropped, on phones that support it. */
function dragged(on: boolean) {
  navigator.vibrate?.(on ? 200 : 300)
  emit('dragging', on)
}
const data = useDataStore()

// The drag library reorders this local copy. The store stays the truth and replaces it after the server answers.
const items = ref<Card[]>([])
watch(() => props.cards, cards => { items.value = [...cards] }, { immediate: true })

/** The card the dropped one now sits after, or null if it is first. Archived cards count, as they are still in the DOM. */
function moved(event: SortableEvent & { data?: Card }) {
  const card = event.data
  if (!card || event.newIndex === undefined) return
  const others = items.value.filter(other => other.id !== card.id)
  void data.moveCard(card, props.list.id, others[event.newIndex - 1]?.id ?? null)
}

function rename(event: FocusEvent) {
  const title = (event.target as HTMLInputElement).value.trim()
  if (title && title !== props.list.title) void data.guard(() => data.save('list', props.list, { title }))
}

function add({ text, more }: EntryEvent) {
  if (more) emit('add', { listId: props.list.id, title: text })
  else void data.addCard(props.list.id, { title: text })
}
</script>
