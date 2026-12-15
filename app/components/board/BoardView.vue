<style lang="scss">
.lists-row {
  display: inline-block;
  white-space: nowrap;

  > * {
    display: inline-block;
    vertical-align: top;
  }
}

.list-cards {
  min-height: 1px;
}

.card-placeholder {
  opacity: .4;
}
</style>

<template>
  <div class="board-container">
    <div class="board">
      <div class="lists-container">
        <VueDraggable
          v-model="items"
          class="lists-row"
          draggable=".draggable-wrapper"
          handle=".list-drag-handle"
          :force-fallback="true"
          :fallback-tolerance="3"
          :delay="150"
          :delay-on-touch-only="true"
          :animation="150"
          ghost-class="card-placeholder"
          @start="$emit('dragging', true)"
          @end="$emit('dragging', false)"
          @update="listMoved"
        >
          <div v-for="list in items" v-show="!list.archived || showArchived" :key="list.id" class="draggable-wrapper">
            <BoardList
              :list="list"
              :cards="data.cardsByList.get(list.id) ?? []"
              :show-archived="showArchived"
              @edit="card => draft = { listId: card.list_id, title: card.title, card }"
              @add="entry => draft = entry"
              @dragging="$emit('dragging', $event)"
            />
          </div>
        </VueDraggable>
        <div class="new-list">
          <ui-item-entry placeholder="Add a list" @enter="addList" />
        </div>
      </div>
    </div>
    <CardModal :draft="draft" @cancel="draft = null" @submit="submit" @archive="archive" />
  </div>
</template>

<script setup lang="ts">
import { VueDraggable, type SortableEvent } from 'vue-draggable-plus'
import type { Card, List } from '~~/shared/types'
import type { CardDraft } from './CardModal.vue'
import type { EntryEvent } from '~/components/ui/UiItemEntry.vue'

const props = defineProps<{ projectId: number, showArchived: boolean }>()
defineEmits<{ dragging: [on: boolean] }>()
const data = useDataStore()
const draft = ref<CardDraft | null>(null)

const items = ref<List[]>([])
watch(() => data.listsByProject.get(props.projectId), lists => { items.value = [...(lists ?? [])] }, { immediate: true })

function listMoved(event: SortableEvent & { data?: List }) {
  const list = event.data
  if (!list || event.newIndex === undefined) return
  const others = items.value.filter(other => other.id !== list.id)
  void data.moveList(list, others[event.newIndex - 1]?.id ?? null)
}

async function addList({ text }: EntryEvent) {
  const list = await data.addList(props.projectId, text)
  if (!list) return
  await nextTick()
  document.querySelector<HTMLInputElement>(`[data-id="${list.id}"] .item-entry input`)?.focus()
}

async function submit(values: { title: string, description: string | null, due_date: string | null }) {
  const current = draft.value
  draft.value = null
  if (!current) return
  if (current.card) await data.guard(() => data.save('card', current.card!, values))
  else await data.addCard(current.listId, values)
}

async function archive(card: Card) {
  if (await data.archiveCard(card)) draft.value = null
}
</script>
