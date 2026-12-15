<style lang="scss" scoped>
  .card {
    position: relative;
    border-radius: 3px;
    transition: background-color .25s ease-in-out;
    &:not(.archived) {
      &:hover,
      &:active,
      &:focus {
        background-color: rgb(225 225 225);
        cursor: pointer
      }
    }
    &.icons_draggable {
      cursor: initial;
      .icons {
        display: none
      }
      .item-title {
        max-width: 100%
      }
    }
    &.isnt_draggable {
      cursor: initial
    }
  }
  .icons {
    position: absolute;
    top: 10px;
    right: 10px;
    display: grid;
    grid-auto-flow: column;
    gap: .5rem;
    cursor: pointer
  }
  .icon {
    width: 1.1rem;
    height: 1.1rem;
    transition: color .25s ease-in-out;
    &:hover {
      color: black
    }
  }
  .is-overdue {
    color: red;
    border: 1px solid red;
    .item-date {
      color: red
    }
  }
  .icon-edit {
    opacity: 0;
    .card:hover & {
      opacity: 1
    }
  }
  @media (hover: none) {
    .icon-edit {
      .card & {
        opacity: 1
      }
    }
  }
</style>

<template>
  <div class="card" :class="classes" :data-id="card.id" @click="edit">
    <div class="icons">
      <template v-if="icons">
        <template v-if="card.archived">
          <font-awesome-icon :icon="['fas', 'box-archive']" class="icon icon-edit" @click.stop="$emit('unarchive', card)" />
          <font-awesome-icon :icon="['fas', 'trash-can']" class="icon icon-edit" @click.stop="$emit('remove', card)" />
        </template>
        <font-awesome-icon v-else :icon="['fas', 'box-archive']" class="icon icon-edit" @click.stop="$emit('archive', card)" />
      </template>
    </div>
    <div>
      <!-- Only the first word is treated as a link -->
      <p v-if="firstWordIsLink" class="item-title">
        <a target="_blank" rel="noopener" :href="firstWord" @click.stop v-text="formatURL(firstWord)" />
        <span v-text="` ${rest}`" />
      </p>
      <p v-else class="item-title" v-text="card.title" />
      <p v-if="hasDescription">
        <font-awesome-icon :icon="['fas', 'bars']" />
      </p>
      <p v-if="view.parts" class="item-date">
        <font-awesome-icon :icon="['fas', 'calendar-days']" />
        {{ `${view.parts.day} ${view.parts.dayNo} ${view.parts.month} - ${daysRemaining(view.parts.unix)}` }}
      </p>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Card } from '~~/shared/types'
import { cardView } from '~/utils/derive'
import { daysRemaining } from '~/utils/dates'
import { formatURL, validURL } from '~/utils/url'

const props = withDefaults(defineProps<{ card: Card, icons?: boolean }>(), { icons: true })
const emit = defineEmits<{ edit: [card: Card], archive: [card: Card], unarchive: [card: Card], remove: [card: Card] }>()

const view = computed(() => cardView(props.card))
const words = computed(() => props.card.title.split(' '))
const firstWord = computed(() => words.value[0] ?? '')
const rest = computed(() => words.value.slice(1).join(' '))
const firstWordIsLink = computed(() => validURL(firstWord.value))
const hasDescription = computed(() => !!props.card.description && !['<p></p>', ' '].includes(props.card.description))
const classes = computed(() => ({
  'is-due': view.value.due, 'is-overdue': view.value.overdue, icons_draggable: !props.icons, archived: !!props.card.archived
}))

function edit() {
  if (!props.card.archived) emit('edit', props.card)
}
</script>
