<script setup>
import theme from '~~/app/ui/nuxt-ui-editor-theme';
import { computed, provide, useAttrs, watch } from 'vue';
import { defu } from 'defu';
import { Primitive, useForwardProps } from 'reka-ui';
import { mergeAttributes } from '@tiptap/core';
import Code from '@tiptap/extension-code';
import HorizontalRule from '@tiptap/extension-horizontal-rule';
import Image from '@tiptap/extension-image';
import Mention from '@tiptap/extension-mention';
import Placeholder from '@tiptap/extension-placeholder';
import { Markdown } from '@tiptap/markdown';
import StarterKit from '@tiptap/starter-kit';
import { useEditor, EditorContent } from '@tiptap/vue-3';
import { reactiveOmit } from '@vueuse/core';
import { useAppConfig } from '#imports';
import { useComponentUI } from '@nuxt/ui/composables/useComponentUI';
import { createHandlers } from '@nuxt/ui/utils/editor';
import { tv } from '@nuxt/ui/utils/tv';

defineOptions({ inheritAttrs: false });

const props = defineProps({
  as: { type: null, required: false },
  modelValue: { type: null, required: false },
  contentType: { type: String, required: false },
  starterKit: { type: Object, required: false },
  placeholder: { type: [String, Object], required: false },
  markdown: { type: Object, required: false },
  image: { type: [Boolean, Object], required: false, default: true },
  mention: { type: [Boolean, Object], required: false, default: true },
  handlers: { type: null, required: false },
  class: { type: null, required: false },
  ui: { type: Object, required: false },
  extensions: { type: Array, required: false },
  injectCSS: { type: Boolean, required: false },
  injectNonce: { type: null, required: false },
  autofocus: { type: [String, Number, Boolean, null], required: false },
  editable: { type: Boolean, required: false },
  textDirection: { type: String, required: false },
  editorProps: { type: Object, required: false },
  parseOptions: { type: Object, required: false },
  coreExtensionOptions: { type: Object, required: false },
  enableInputRules: { type: [Array, Boolean], required: false },
  enablePasteRules: { type: [Array, Boolean], required: false },
  enableCoreExtensions: { type: [Boolean, Object], required: false },
  enableContentCheck: { type: Boolean, required: false },
  emitContentError: { type: Boolean, required: false },
  onBeforeCreate: { type: Function, required: false },
  onCreate: { type: Function, required: false },
  onMount: { type: Function, required: false },
  onUnmount: { type: Function, required: false },
  onContentError: { type: Function, required: false },
  onUpdate: { type: Function, required: false },
  onSelectionUpdate: { type: Function, required: false },
  onTransaction: { type: Function, required: false },
  onFocus: { type: Function, required: false },
  onBlur: { type: Function, required: false },
  onDestroy: { type: Function, required: false },
  onPaste: { type: Function, required: false },
  onDrop: { type: Function, required: false },
  onDelete: { type: Function, required: false },
  enableExtensionDispatchTransaction: { type: Boolean, required: false }
});

const emit = defineEmits(['update:modelValue']);

defineSlots();

const attrs = useAttrs();
const appConfig = useAppConfig();
const uiProp = useComponentUI('editor', props);
const ui = computed(() => tv({ extend: tv(theme), ...appConfig.ui?.editor || {} })({
  placeholderMode: typeof props.placeholder === 'object' ? props.placeholder.mode : undefined
}));

const rootProps = useForwardProps(
  reactiveOmit(
    props,
    'starterKit',
    'extensions',
    'editorProps',
    'contentType',
    'class',
    'placeholder',
    'markdown',
    'image',
    'mention',
    'handlers'
  )
);

const editorProps = computed(() => defu(props.editorProps, {
  attributes: {
    autocomplete: 'off',
    autocorrect: 'off',
    autocapitalize: 'off',
    ...attrs,
    class: ui.value.base({ class: uiProp.value?.base })
  }
}));

const contentType = computed(() => (
  props.contentType || (typeof props.modelValue === 'string' ? 'html' : 'json')
));

const starterKit = computed(() => defu(props.starterKit, {
  code: false,
  horizontalRule: false,
  dropcursor: {
    color: 'var(--ui-primary)',
    width: 2
  },
  link: {
    openOnClick: false
  }
}));

const placeholder = computed(() => {
  const options = typeof props.placeholder === 'string'
    ? { placeholder: props.placeholder }
    : props.placeholder;
  const { mode, ...rest } = options || {};
  return defu(rest, {
    showOnlyWhenEditable: false,
    showOnlyCurrent: true
  });
});

const markdown = computed(() => defu(props.markdown, {
  markedOptions: {
    gfm: true
  }
}));

const image = computed(() => typeof props.image === 'boolean' ? {} : props.image);

const mention = computed(() => defu(typeof props.mention === 'boolean' ? {} : props.mention, {
  HTMLAttributes: {
    class: 'mention'
  },
  renderText({ node }) {
    return `${node.attrs.mentionSuggestionChar ?? '@'}${node.attrs.label ?? node.attrs.id}`;
  },
  renderHTML({ options, node }) {
    return [
      'span',
      mergeAttributes({ 'data-type': 'mention' }, options.HTMLAttributes),
      `${node.attrs.mentionSuggestionChar ?? '@'}${node.attrs.label ?? node.attrs.id}`
    ];
  }
}));

const extensions = computed(() => [
  contentType.value === 'markdown' && Markdown.configure(markdown.value),
  StarterKit.configure(starterKit.value),
  Code.extend({
    excludes: 'code'
  }),
  HorizontalRule.extend({
    renderHTML() {
      return [
        'div',
        mergeAttributes(this.options.HTMLAttributes, { 'data-type': this.name }),
        ['hr']
      ];
    }
  }),
  props.image !== false && Image.configure(image.value),
  props.mention !== false && Mention.configure(mention.value),
  props.placeholder && Placeholder.configure(placeholder.value),
  ...props.extensions || []
].filter((extension) => !!extension));

const editor = useEditor({
  ...rootProps.value,
  content: props.modelValue,
  contentType: contentType.value,
  extensions: extensions.value,
  editorProps: editorProps.value,
  onCreate: ({ editor }) => {
    if (props.placeholder) {
      editor.view.dispatch(editor.state.tr);
    }
  },
  onUpdate: ({ editor }) => {
    let value;
    try {
      if (contentType.value === 'html') {
        value = editor.getHTML();
      } else if (contentType.value === 'json') {
        value = editor.getJSON();
      } else if (contentType.value === 'markdown') {
        value = editor.getMarkdown();
      }
    } catch {
      value = editor.getText();
    }

    emit('update:modelValue', value);
  }
});

watch(() => props.modelValue, (newValue) => {
  if (!editor.value || newValue == null) return;

  const currentContent = contentType.value === 'html'
    ? editor.value.getHTML()
    : contentType.value === 'json'
      ? JSON.stringify(editor.value.getJSON())
      : contentType.value === 'markdown'
        ? editor.value.getMarkdown()
        : editor.value.getText();
  const nextContent = contentType.value === 'json' && typeof newValue === 'object'
    ? JSON.stringify(newValue)
    : String(newValue);

  if (currentContent !== nextContent) {
    const currentPos = editor.value.state.selection.from;
    editor.value.commands.setContent(newValue, { contentType: contentType.value });
    if (currentPos <= editor.value.state.doc.content.size) {
      editor.value.commands.setTextSelection(currentPos);
    }
  }
});

const handlers = computed(() => ({
  ...createHandlers(),
  ...props.handlers
}));

provide('editorHandlers', handlers);

defineExpose({
  editor
});
</script>

<template>
  <Primitive :as="as" data-slot="root" :class="ui.root({ class: [uiProp?.root, props.class] })">
    <template v-if="editor">
      <slot :editor="editor" :handlers="handlers" />

      <EditorContent
        role="presentation"
        :editor="editor"
        data-slot="content"
        :class="ui.content({ class: uiProp?.content })"
      />
    </template>
  </Primitive>
</template>
