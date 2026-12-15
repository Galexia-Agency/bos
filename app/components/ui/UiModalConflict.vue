<style scoped>
  .before-after {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
    gap: 1rem
  }
  p {
    margin-bottom: 1rem
  }
</style>

<template>
  <ui-modal :active="!!ui.conflict" :cancellable="false">
    <div v-if="ui.conflict" class="query-form card">
      <form class="card-content" @submit.prevent="submit">
        <h2>Please resolve the conflicts to continue</h2>
        <p>It seems like some of this data has been updated by someone else whilst you've been editing it.</p>
        <p style="font-weight: bold">
          Data that has changed: {{ ui.conflict.label }}
        </p>
        <template v-if="ui.conflict.field.input === 'editor'">
          <div class="before-after">
            <EditorField :model-value="text(ui.conflict.theirs)" label="Content from the database" disabled />
            <EditorField :model-value="text(ui.conflict.mine)" label="Your content" disabled />
          </div>
          <EditorField v-model="updatedText" label="Your updated content" />
        </template>
        <template v-else>
          <div class="before-after">
            <FieldInput :field="ui.conflict.field" :model-value="ui.conflict.theirs as string" label="Content from the database" disabled />
            <FieldInput :field="ui.conflict.field" :model-value="ui.conflict.mine as string" label="Your content" disabled />
            <FieldInput v-model="updated" :field="ui.conflict.field" label="Your updated content" autofocus />
          </div>
        </template>
        <ui-button style-type="primary" type="submit" style="margin-top: 1rem">
          Resolve
        </ui-button>
        <p style="margin-top: .5rem; font-weight: 700; font-size: .8em">
          Please note, once you click resolve, all previous data will be lost
        </p>
      </form>
    </div>
  </ui-modal>
</template>

<script setup lang="ts">
const ui = useUiStore()
const updated = ref<string | number | boolean | null | undefined>('')
const text = (value: unknown) => value === null || value === undefined ? '' : String(value)
// The rich-text editor works in strings.
const updatedText = computed({ get: () => text(updated.value), set: value => { updated.value = value ?? '' } })

// Start from the person's own value each time a new conflict appears.
watch(() => ui.conflict, conflict => { if (conflict) updated.value = conflict.mine as string }, { immediate: true })

function submit() {
  ui.conflict?.resolve(updated.value)
}
</script>
