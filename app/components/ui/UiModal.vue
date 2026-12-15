<style scoped>
  .modal {
    display: flex
  }
  .modal-enter-active,
  .modal-leave-active {
    transition: opacity .33s ease-in-out
  }
  .modal-enter-from,
  .modal-leave-to {
    opacity: 0
  }
</style>

<template>
  <transition name="modal">
    <div v-if="active" class="modal">
      <div class="modal-background" @mousedown="cancel" />
      <div class="modal-content">
        <slot />
      </div>
    </div>
  </transition>
</template>

<script setup lang="ts">
const props = withDefaults(defineProps<{ active: boolean, cancellable?: boolean }>(), { cancellable: true })
const emit = defineEmits<{ close: [] }>()

const cancel = () => props.cancellable && emit('close')
const onKey = (event: KeyboardEvent) => event.key === 'Escape' && props.active && cancel()

onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>
