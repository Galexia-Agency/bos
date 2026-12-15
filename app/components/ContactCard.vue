<style scoped lang="scss">
  svg {
    color: var(--primaryColor)
  }
  .fa-address-card {
    margin-bottom: 1rem;
    font-size: 3rem
  }
  .edit {
    float: right;
    svg {
      font-size: 1.25rem
    }
  }
  a {
    display: block;
    padding: .25rem
  }
  h3 {
    margin-bottom: .5em
  }
</style>

<template>
  <div class="card">
    <div class="card-content">
      <font-awesome-icon :icon="['fas', 'address-card']" />
      <button type="button" class="edit" aria-label="Edit contact" @click="$emit('edit', contact)">
        <font-awesome-icon :icon="['fas', 'pen-to-square']" />
      </button>
      <h2 v-text="name" />
      <h3 v-if="contact.role" v-text="contact.role" />
      <a v-for="email in list(contact.email)" :key="email" target="_blank" rel="noopener" :href="`mailto:${email.toLowerCase()}`">
        <font-awesome-icon :icon="['fas', 'envelope']" />
        {{ email.toLowerCase() }}
      </a>
      <a v-for="tel in list(contact.tel)" :key="tel" target="_blank" rel="noopener" :href="`tel:${tel}`">
        <font-awesome-icon :icon="['fas', 'phone']" />
        {{ tel }}
      </a>
      <a v-if="contact.facebook" target="_blank" rel="noopener" :href="contact.facebook">
        <font-awesome-icon :icon="['fab', 'facebook-f']" />
        {{ contact.facebook }}
      </a>
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Contact } from '~~/shared/types'

const props = defineProps<{ contact: Contact }>()
defineEmits<{ edit: [contact: Contact] }>()

const list = (value: string | null) => value ? value.split(',').map(part => part.trim()).filter(Boolean) : []
const name = computed(() => {
  const { f_name: first, l_name: last, title } = props.contact
  if (title && first && last) return `${first} ${last} (${title})`

  return first && last ? `${first} ${last}` : first
})
</script>
