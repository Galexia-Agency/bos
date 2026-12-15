<style lang="scss">
/* Editor objects */
.editor_object_standard {
  background: var(--back);
  border: 3px solid var(--base);
  border-radius: 10px;
  transition: .6s border cubic-bezier(.165, .84, .44, 1);
  h3 {
    position: relative;
    left: 2rem;
    width: fit-content;
    padding: .6rem;
    color: var(--fore);
    background: var(--base);
    border-radius: 0 0 10px 10px
  }
  #wrapper--rich_editor {
    margin: 2rem;
    background: var(--back)
  }

  /* State */
  &.is-active {
    opacity: .4
  }
}
.editor_object_complex {
  display: grid;
  padding: 2rem;
  background: var(--back);
  border: 2px solid var(--base);
  border-radius: 10px;
  transition: .6s border cubic-bezier(.165, .84, .44, 1);

  /* State */
  &.is-active {
    opacity: .4
  }
}

/* Editor */
button.menu_button {
  display: inline-flex;
  border: 1px solid transparent;
  border-radius: .25em;
  &:focus {
    box-shadow: none
  }
  &.is-active {
    border: 1px solid black
  }
}
#wrapper--rich_editor .control {
  height: auto;
  min-height: calc(120px + 48px);
  padding: 0;
  &:focus-within {
    border-color: var(--primaryColor);
    box-shadow: 0 0 0 .125em rgb(50 115 220 / 25%)
  }
}
#wrapper--rich_editor[disabled] .control {
  min-height: 120px
}
div#rich_editor {
  padding: 0;
  ul[data-type='taskList'] {
    padding: 0;
    list-style: none;
    li {
      display: flex;
      align-items: center;
      label {
        flex: 0 0 auto;
        margin-right: .5rem
      }
    }
  }
  div[contenteditable] {
    height: 100%;
    min-height: 120px;
    max-height: 40vh;
    padding: .625em;
    overflow-y: auto;
    white-space: pre-wrap;
    outline: none;
    appearance: none;
    resize: vertical;
    scrollbar-gutter: stable;
    > div:not(:first-child),
    > p:not(:first-child) {
      margin: .6rem 0
    }
    ul {
      list-style: disc
    }
    ol {
      list-style: numeric
    }
    ol,
    ul {
      margin-left: 1.2em
    }
    hr {
      background-color: var(--thumbBG)
    }
    img {
      margin: 1rem 0
    }
    a {
      text-decoration: underline
    }
  }
}

/* Responsive */
@media (max-width: 768px) {
  div#rich_editor > div[contenteditable] img {
    max-width: 100%
  }
}
@media (max-width: 576px) {
  .editor_object_standard {
    h3 {
      left: 1rem
    }
    #wrapper--rich_editor {
      margin: 1rem
    }
  }
  .editor_object_complex {
    padding: 1rem
  }
}

// -----------------------------
// Menu
// -----------------------------

/* Outer container of menu */
.menu_bar_wrapper {
  border-bottom: 1px solid #DBDBDB;

  /* Inner container of menu */
  #menu_bar {
    padding: 0 1em;
    button {
      margin: .8rem 1rem .6rem 0;
      padding: 0;
      background-color: transparent
    }
    svg {
      width: 20px;
      height: 20px
    }
  }
}
#wrapper--rich_editor[disabled] {
  pointer-events: none;
  button svg * {
    fill: #7A7A7A
  }
  .textarea,
  .textarea:hover {
    color: #7A7A7A;
    border-color: #DBDBDB;
    box-shadow: none
  }
}
</style>

<style lang="scss" scoped>
.input_pop_up {
  padding: 0 1em;
  input {
    margin: .8rem 1rem .6rem 0
  }
  .input:not(#img_uploader) {
    width: calc(100% - 105px)
  }
  .button {
    display: inline;
    margin: .8rem 0 .6rem
  }
}
</style>

<template>
  <div id="wrapper--rich_editor" class="field" :disabled="disabled || undefined">
    <label v-if="label" class="label">{{ label }}</label>
    <div class="control textarea">
      <div v-if="!disabled && editor" class="menu_bar_wrapper">
        <div id="menu_bar" :class="{ editorFocused: focused }">
          <button v-for="item in buttons" :key="item.title" type="button" class="fadeIn menu_button" :class="{ 'is-active': item.active?.() }" :title="item.title" @click="item.run()">
            <span class="svg" v-html="item.icon" />
          </button>
        </div>
        <form v-if="linkOpen" class="input_pop_up" @submit.prevent="setLink">
          <input v-model="linkUrl" type="text" placeholder="Link URL" aria-label="Link URL" required class="input">
          <button type="submit" class="button is-primary">
            Submit
          </button>
        </form>
        <input ref="file" type="file" accept="image/png,image/jpeg,image/gif,image/webp" hidden @change="onFile">
      </div>
      <EditorContent id="rich_editor" :editor="editor" :class="{ editorFocused: focused }" />
    </div>
  </div>
</template>
<script setup lang="ts">
import { TaskItem, TaskList } from '@tiptap/extension-list'
import Image from '@tiptap/extension-image'
import StarterKit from '@tiptap/starter-kit'
import { EditorContent, useEditor } from '@tiptap/vue-3'
import Compressor from 'compressorjs'
import bold from '~/assets/svg/editor/bold.svg?raw'
import checklist from '~/assets/svg/editor/checklist.svg?raw'
import rule from '~/assets/svg/editor/horizontal-rule.svg?raw'
import image from '~/assets/svg/editor/image.svg?raw'
import italic from '~/assets/svg/editor/italic.svg?raw'
import link from '~/assets/svg/editor/link.svg?raw'
import ol from '~/assets/svg/editor/ol.svg?raw'
import redo from '~/assets/svg/editor/redo.svg?raw'
import ul from '~/assets/svg/editor/ul.svg?raw'
import underline from '~/assets/svg/editor/underline.svg?raw'
import undo from '~/assets/svg/editor/undo.svg?raw'

const model = defineModel<string | null>({ default: '' })
defineProps<{ label?: string, disabled?: boolean }>()
const ui = useUiStore()
const focused = ref(false)
const linkOpen = ref(false)
const linkUrl = ref('')
const file = ref<HTMLInputElement>()
const MAX_BYTES = 10 * 1024 * 1024

// Pictures keep the loading="lazy" attribute so long cards do not load every image at once.
const LazyImage = Image.extend({
  addAttributes() {
    return { ...this.parent?.(), loading: { default: 'lazy' } }
  }
})

const editor = useEditor({
  content: model.value ?? '',
  editable: true,
  extensions: [StarterKit.configure({ link: { openOnClick: false } }), TaskList, TaskItem.configure({ nested: true }), LazyImage],
  onUpdate: ({ editor: updated }) => { model.value = updated.getHTML() },
  onFocus: () => { focused.value = true },
  onBlur: () => { focused.value = false }
})

// Follow changes made from outside, such as choosing "Your content" in a conflict, without disturbing typing.
watch(model, value => {
  if (editor.value && !editor.value.isFocused && value !== editor.value.getHTML()) editor.value.commands.setContent(value ?? '', { emitUpdate: false })
})
watch(() => editor.value, current => current?.setEditable(true))

const chain = () => editor.value!.chain().focus()
const buttons = computed(() => [
  { title: 'Bold', icon: bold, run: () => chain().toggleBold().run(), active: () => editor.value?.isActive('bold') },
  { title: 'Italic', icon: italic, run: () => chain().toggleItalic().run(), active: () => editor.value?.isActive('italic') },
  { title: 'Underline', icon: underline, run: () => chain().toggleUnderline().run(), active: () => editor.value?.isActive('underline') },
  { title: 'Ordered list', icon: ol, run: () => chain().toggleOrderedList().run(), active: () => editor.value?.isActive('orderedList') },
  { title: 'Bullet list', icon: ul, run: () => chain().toggleBulletList().run(), active: () => editor.value?.isActive('bulletList') },
  { title: 'Checklist', icon: checklist, run: () => chain().toggleTaskList().run(), active: () => editor.value?.isActive('taskList') },
  { title: 'Horizontal line', icon: rule, run: () => chain().setHorizontalRule().run() },
  { title: 'Hyperlink', icon: link, active: () => editor.value?.isActive('link'), run: () => editor.value?.isActive('link') ? chain().unsetLink().run() : openLink() },
  { title: 'Image', icon: image, run: () => file.value?.click() },
  { title: 'Undo', icon: undo, run: () => chain().undo().run() },
  { title: 'Redo', icon: redo, run: () => chain().redo().run() }
])

function openLink() {
  linkUrl.value = ''
  linkOpen.value = !linkOpen.value
}

function setLink() {
  chain().setLink({ href: linkUrl.value }).run()
  linkOpen.value = false
}

/** Compress, upload straight away, then put the returned address in the text. Nothing is embedded. */
function onFile(event: Event) {
  const input = event.target as HTMLInputElement
  const picked = input.files?.[0]
  input.value = ''
  if (!picked) return
  if (picked.size > MAX_BYTES) return ui.showError('That image is too big. Please compress it to 10MB or lower.')
  // GIFs are left alone: compressing would flatten the animation.
  const prepared = picked.type === 'image/gif'
    ? Promise.resolve(picked)
    : new Promise<Blob>((resolve, reject) => new Compressor(picked, { quality: 0.6, success: resolve, error: reject }))
  prepared
    .then(blob => api<{ url: string }>('/api/images', { method: 'POST', raw: blob }))
    .then(({ url }) => chain().setImage({ src: url }).run())
    .catch((error: unknown) => ui.showError(describe(error)))
}

onBeforeUnmount(() => editor.value?.destroy())
</script>
