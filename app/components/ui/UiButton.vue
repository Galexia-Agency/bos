<template>
  <div class="control">
    <button
      ref="button"
      :type="type"
      :class="`button is-${styleType}`"
      v-bind="$attrs"
      :disabled="disabled"
    >
      <slot />
    </button>
  </div>
</template>

<script setup lang="ts">
defineOptions({ inheritAttrs: false })
const props = withDefaults(defineProps<{ type?: 'button' | 'submit', styleType?: string, disabled?: boolean, autofocus?: boolean }>(), { type: 'button', styleType: 'button' })
const button = ref<HTMLButtonElement>()

onMounted(() => props.autofocus && button.value?.focus())
</script>
