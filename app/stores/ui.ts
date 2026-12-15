import { defineStore } from 'pinia'
import type { Field } from '~~/shared/models/fields'

export interface ConflictPrompt {
  label: string
  field: Field
  mine: unknown
  theirs: unknown
  resolve: (value: unknown) => void
}

export interface FormSpec {
  title?: string
  fields: Record<string, Field>
  values: Record<string, unknown>
  /** Called after a field changes, so a form can fill in related fields. */
  onChange?: (values: Record<string, unknown>, key: string) => void
}

/** Modal state and the loading bar. Each prompt is a promise: callers just await the answer. */
export const useUiStore = defineStore('ui', () => {
  const pending = ref(0)
  const confirmation = ref<{ text: string, resolve: (answer: boolean) => void } | null>(null)
  const error = ref<{ message: string, data?: unknown } | null>(null)
  const conflict = ref<ConflictPrompt | null>(null)
  const form = ref<{ spec: FormSpec, resolve: (values: Record<string, unknown> | null) => void } | null>(null)
  // Conflicts are answered one at a time, in order.
  let conflictQueue: Promise<unknown> = Promise.resolve()

  const askConfirm = (text: string) => new Promise<boolean>(resolve => {
    confirmation.value = { text, resolve: answer => { confirmation.value = null; resolve(answer) } }
  })

  const openForm = (spec: FormSpec) => new Promise<Record<string, unknown> | null>(resolve => {
    form.value = { spec, resolve: values => { form.value = null; resolve(values) } }
  })

  function resolveConflict(prompt: Omit<ConflictPrompt, 'resolve'>) {
    const answer = conflictQueue.then(() => new Promise<unknown>(resolve => {
      conflict.value = { ...prompt, resolve: value => { conflict.value = null; resolve(value) } }
    }))
    conflictQueue = answer.catch(() => {})

    return answer
  }

  const showError = (message: string, data?: unknown) => { error.value = { message, data } }

  return { pending, confirmation, error, conflict, form, askConfirm, openForm, resolveConflict, showError }
})
