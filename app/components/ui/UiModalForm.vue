<template>
  <ui-modal :active="!!ui.form" @close="ui.form?.resolve(null)">
    <form v-if="ui.form" class="query-form card" @submit.prevent="submit">
      <div class="card-content">
        <template v-for="(field, key, index) in visible" :key="key">
          <FieldInput
            v-model="values[key]"
            :field="field"
            :name="key"
            :autofocus="index === 0"
            @update:model-value="ui.form.spec.onChange?.(values, key)"
          />
        </template>
        <div class="field is-grouped">
          <ui-button type="submit" style-type="primary" :disabled="!valid">
            {{ values.id ? 'Update' : 'Add' }}
          </ui-button>
          <ui-button style-type="text" @click="ui.form.resolve(null)">
            Cancel
          </ui-button>
        </div>
      </div>
    </form>
  </ui-modal>
</template>

<script setup lang="ts">
import type { Field } from '~~/shared/models/fields'
import { projectOngoingLabel } from '~~/shared/models/fields'

const ui = useUiStore()
type FormValues = Record<string, string | number | boolean | null | undefined>
const values = ref<FormValues>({})

// Take a fresh copy each time a form opens, so cancelling never touches the stored row.
watch(() => ui.form, form => { if (form) values.value = structuredClone(toRaw(form.spec.values)) as FormValues }, { immediate: true })

const visible = computed(() => {
  const fields = Object.entries(ui.form?.spec.fields ?? {}).filter(([, field]) => !field.hidden)

  return Object.fromEntries(fields.map(([key, field]) => [key, key === 'ongoing'
    ? { ...field, label: projectOngoingLabel(values.value.start_date as string | undefined) } satisfies Field
    : field]))
})
const valid = computed(() => Object.entries(visible.value).every(([key, field]) => !field.required || String(values.value[key] ?? '').trim() !== ''))

function submit() {
  if (valid.value) ui.form?.resolve(values.value)
}
</script>
