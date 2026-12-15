<template>
  <ui-input
    v-model="model"
    :name="name"
    :label="label ?? (field.label + (field.required ? ' *' : ''))"
    :type="type"
    :options="field.options"
    :blank="field.input === 'select' && !field.required"
    :required="field.required"
    :disabled="disabled"
    :autofocus="autofocus"
    :no-spaces="field.noSpaces"
    :pattern="field.noSpaces ? '[^\\s]+' : undefined"
    :prefix="field.input === 'currency' ? '£' : undefined"
    :help="field.help"
  />
</template>

<script setup lang="ts">
import type { Field } from '~~/shared/models/fields'

const model = defineModel<string | number | boolean | null | undefined>()
const props = defineProps<{ field: Field, name?: string, label?: string, disabled?: boolean, autofocus?: boolean }>()

// The input kinds in the field maps, as the HTML input types the UI component understands.
const type = computed(() => ({ currency: 'number', tel: 'text', editor: 'textarea' } as Record<string, string>)[props.field.input] ?? props.field.input)
</script>
