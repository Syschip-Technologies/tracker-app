<script setup lang="ts">
import type { ButtonProps, ButtonSlots } from '@nuxt/ui';

defineOptions({ inheritAttrs: false });

type AppButtonTone = 'primary' | 'secondary' | 'example' | 'danger';

// UButton owns the underlying control API; this wrapper owns only its semantic tone.
interface AppButtonProps extends /* @vue-ignore */ Omit<ButtonProps, 'color' | 'variant'> {
  tone?: AppButtonTone;
}

const props = withDefaults(defineProps<AppButtonProps>(), {
  tone: 'primary'
});
defineSlots<ButtonSlots>();

const sharedClasses = 'border shadow-none transition-[background-color,border-color,color,transform] duration-[160ms]';
const toneClasses: Record<AppButtonTone, string> = {
  primary: [
    sharedClasses,
    'border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] text-[color:var(--app-soft-primary-text)]',
    'hover:border-[color:var(--app-soft-primary-border)] hover:bg-[color:var(--app-soft-primary-hover-bg)] hover:text-[color:var(--app-soft-primary-text)] active:bg-[color:var(--app-soft-primary-bg)]',
    'disabled:border-[color:var(--app-soft-primary-border)] disabled:bg-[color:var(--app-soft-primary-bg)] disabled:text-[color:var(--app-soft-primary-text)] aria-disabled:border-[color:var(--app-soft-primary-border)] aria-disabled:bg-[color:var(--app-soft-primary-bg)] aria-disabled:text-[color:var(--app-soft-primary-text)]',
    'focus-visible:border-[color:var(--app-soft-primary-border)] focus-visible:bg-[color:var(--app-soft-primary-hover-bg)] focus-visible:text-[color:var(--app-soft-primary-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--app-soft-primary-border)]'
  ].join(' '),
  secondary: [
    sharedClasses,
    'border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-[color:var(--app-soft-secondary-text)]',
    'hover:border-[color:var(--app-soft-secondary-border)] hover:bg-[color:var(--app-soft-secondary-hover-bg)] hover:text-[color:var(--app-soft-secondary-text)] active:bg-[color:var(--app-soft-secondary-bg)]',
    'disabled:border-[color:var(--app-soft-secondary-border)] disabled:bg-[color:var(--app-soft-secondary-bg)] disabled:text-[color:var(--app-soft-secondary-text)] aria-disabled:border-[color:var(--app-soft-secondary-border)] aria-disabled:bg-[color:var(--app-soft-secondary-bg)] aria-disabled:text-[color:var(--app-soft-secondary-text)]',
    'focus-visible:border-[color:var(--app-soft-secondary-border)] focus-visible:bg-[color:var(--app-soft-secondary-hover-bg)] focus-visible:text-[color:var(--app-soft-secondary-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--app-soft-secondary-border)]'
  ].join(' '),
  danger: [
    sharedClasses,
    'border-transparent bg-error/15 text-error',
    'hover:border-transparent hover:bg-error/25 hover:text-error active:bg-error/20',
    'disabled:border-transparent disabled:bg-error/10 disabled:text-error/50 aria-disabled:border-transparent aria-disabled:bg-error/10 aria-disabled:text-error/50',
    'focus-visible:border-transparent focus-visible:bg-error/25 focus-visible:text-error focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-error/50'
  ].join(' '),
  example: [
    sharedClasses,
    'border-[color:var(--example-helper-button-border)] bg-[color:var(--example-helper-button-bg)] text-[color:var(--ui-text)]',
    'hover:border-[color:var(--example-helper-button-hover-border)] hover:bg-[color:var(--example-helper-button-hover-bg)] hover:text-[color:var(--ui-text)] active:bg-[color:var(--example-helper-button-bg)]',
    'disabled:border-[color:var(--example-helper-button-border)] disabled:bg-[color:var(--example-helper-button-bg)] disabled:text-[color:var(--ui-text)] aria-disabled:border-[color:var(--example-helper-button-border)] aria-disabled:bg-[color:var(--example-helper-button-bg)] aria-disabled:text-[color:var(--ui-text)]',
    'focus-visible:border-[color:var(--example-helper-button-hover-border)] focus-visible:bg-[color:var(--example-helper-button-hover-bg)] focus-visible:text-[color:var(--ui-text)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[color:var(--example-helper-button-hover-border)]'
  ].join(' ')
};
</script>

<template>
  <UButton
    v-bind="$attrs"
    color="neutral"
    variant="ghost"
    :class="toneClasses[props.tone]"
  >
    <template v-if="$slots.leading" #leading="slotProps">
      <slot name="leading" v-bind="slotProps" />
    </template>

    <template v-if="$slots.default" #default="slotProps">
      <slot v-bind="slotProps" />
    </template>

    <template v-if="$slots.trailing" #trailing="slotProps">
      <slot name="trailing" v-bind="slotProps" />
    </template>
  </UButton>
</template>
