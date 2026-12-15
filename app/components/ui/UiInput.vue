<style lang="scss">
  .help-text {
    display: block;
    font-weight: 400;
    font-size: .8em
  }
  input {
    accent-color: var(--primaryColor)
  }
  .label {
    .textarea,
    .input {
      margin-top: .5em
    }
    &:has(input[type='checkbox']) {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: .5rem;
      align-items: center;
      .control {
        grid-row: 1;
        grid-column: 1
      }
    }
  }
  .select-wrapper {
    position: relative;
    &:after {
      position: absolute;
      top: calc(50% - 2.5px);
      right: 10px;
      width: 10px;
      height: 10px;
      border-right: 1px solid black;
      border-bottom: 1px solid black;
      transform: rotate(45deg);
      content: ''
    }
  }
  .control.withPrefix {
    position: relative;
    &:before {
      position: absolute;
      top: .5em;
      left: 0;
      z-index: 1;
      display: inline-flex;
      width: 2rem;
      height: calc(100% - .5em);
      color: #363636;
      line-height: 1;
      text-align: center;
      content: var(--prefix);
      place-content: center;
      place-items: center
    }
    input {
      padding-left: 2rem
    }
  }
</style>

<template>
  <div class="field">
    <label v-if="label" class="label">{{ label }}<span v-if="help" class="help-text">({{ help }})</span>
      <div class="control" :class="{ withPrefix: prefix }" :style="prefix ? `--prefix: '${prefix}'` : ''">
        <textarea
          v-if="type === 'textarea'"
          ref="field"
          v-model.trim="model"
          :name="name"
          class="textarea"
          :disabled="disabled"
          :required="required"
        />
        <div v-else-if="type === 'select'" class="select-wrapper">
          <select
            ref="field"
            v-model="model"
            :name="name"
            class="input"
            :disabled="disabled"
            :required="required"
          >
            <option v-if="blank" value="" />
            <option v-for="option in options" :key="option" :value="option" v-text="option" />
            <slot />
          </select>
        </div>
        <input
          v-else-if="type === 'checkbox'"
          ref="field"
          v-model="model"
          type="checkbox"
          :name="name"
          :disabled="disabled"
        >
        <input
          v-else-if="type === 'number'"
          ref="field"
          v-model.trim="model"
          type="number"
          step="0.01"
          :name="name"
          class="input"
          :disabled="disabled"
          :required="required"
          :pattern="pattern || undefined"
          @keydown.enter="onEnter"
          @keyup="noSpacesFunction()"
        >
        <input
          v-else
          ref="field"
          v-model.trim="model"
          :type="type"
          :name="name"
          class="input"
          :disabled="disabled"
          :required="required"
          :pattern="pattern || undefined"
          @keydown.enter="onEnter"
          @keyup="noSpacesFunction()"
        >
        <button
          v-if="type === 'date'"
          type="button"
          class="button is-primary"
          :disabled="disabled"
          style="margin-top: .5em"
          @click="model = ''"
        >
          X
        </button>
      </div>
    </label>
  </div>
</template>

<script setup lang="ts">
const model = defineModel<string | number | boolean | null | undefined>()
const props = withDefaults(defineProps<{
  name?: string
  label?: string
  type?: string
  options?: readonly string[]
  /** An empty choice at the top of a select. */
  blank?: boolean
  autofocus?: boolean
  disabled?: boolean
  pattern?: string
  noSpaces?: boolean
  required?: boolean
  help?: string
  prefix?: string
}>(), { type: 'text', options: () => [], name: undefined, label: undefined, pattern: undefined, help: undefined, prefix: undefined })
const emit = defineEmits<{ enter: [event: KeyboardEvent] }>()
const field = ref<HTMLElement>()

onMounted(() => props.autofocus && field.value?.focus())

function noSpacesFunction() {
  if (props.noSpaces && typeof model.value === 'string') model.value = model.value.replaceAll(' ', '')
}

function onEnter(event: KeyboardEvent) {
  noSpacesFunction()
  emit('enter', event)
}
</script>
