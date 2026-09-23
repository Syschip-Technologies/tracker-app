<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core';
import type { LimitContext } from '~/composables/useBillingPaywall';

const props = defineProps<{
  open: boolean;
  unavailable: boolean;
  context: LimitContext | null;
}>();
const emit = defineEmits<{ close: []; details: []; free: []; retry: [] }>();
const { useMobileShell } = useMobileShellRuntime();
const [DefineBody, Body] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();

const isMedia = computed(() => props.context?.resource === 'storage_bytes');
const reduction = computed(() => props.context
  ? Math.max(0, props.context.used + props.context.requestedDelta - props.context.limit)
  : 0);
const title = computed(() => {
  if (props.unavailable) return 'Could not check your plan';
  if (props.context?.isPro) return 'No room left on this account';
  if (props.context?.action === 'create_habit' || props.context?.action === 'restore_habit') return 'Active habit limit reached';
  if (props.context?.action === 'guided_story') return 'Too many items selected';
  if (props.context?.resource === 'story_items') return 'Story limit reached';
  if (isMedia.value) return 'Not enough storage for this upload';
  if (props.context?.action === 'advanced_reminder') return 'This reminder type requires Pro';
  return 'Reminder limit reached';
});
const quantity = computed(() => {
  if (!props.context) return null;
  const { used, limit } = props.context;
  if (isMedia.value) {
    const format = (bytes: number) => bytes >= 1_000_000_000
      ? `${(bytes / 1_000_000_000).toFixed(1)} GB` : `${Math.ceil(bytes / 1_000_000)} MB`;
    return `${format(used)} used of ${format(limit)}`;
  }
  if (props.context.action === 'advanced_reminder') return null;
  const noun = props.context.resource === 'active_habits' ? 'active habits'
    : props.context.resource === 'story_items' ? 'memories and phases' : 'reminders';
  return `${used} / ${limit} ${noun}`;
});
const description = computed(() => {
  if (props.unavailable) return 'Your plan could not be verified. Your work is safe — try again once your connection is stable.';
  if (!props.context) return '';
  if (props.context.isPro) return 'Remove or archive an existing item to make room.';
  if (props.context.resource === 'active_habits') return `Archive ${reduction.value} ${reduction.value === 1 ? 'habit' : 'habits'} to free a slot, or upgrade to Pro for more. Your history isn't affected.`;
  if (props.context.action === 'guided_story') return `Your selection is over the limit by ${reduction.value}. Remove some items or upgrade to Pro. Your proposals stay in review while you decide.`;
  if (props.context.resource === 'story_items') return 'Memories and phases share a combined limit. Upgrade to Pro to add more to your story.';
  if (isMedia.value) return 'All media — photos, videos, and thumbnails — counts toward your storage. Pro includes 10 GB.';
  if (props.context.action === 'advanced_reminder') return 'Custom, Weekly Review, and per-habit reminders are available on Pro. Free includes one daily check-in.';
  return 'You have reached the reminder limit on Free. Upgrade to Pro for more, or remove an existing reminder.';
});
const freeLabel = computed(() => {
  if (props.context?.resource === 'active_habits') return 'Manage habits';
  if (props.context?.action === 'guided_story') return 'Adjust selection';
  if (props.context?.resource === 'story_items') return 'Back to My Story';
  if (isMedia.value) return 'Back to entry';
  if (props.context?.action === 'advanced_reminder') return 'Use daily check-in';
  return 'Manage reminders';
});
const dismissLabel = computed(() => props.context?.action === 'guided_story' ? 'Back to review' : 'Not now');
const howToFreeOpen = ref(false);
</script>

<template>
  <DefineBody>
    <div class="space-y-3">
      <div
        v-if="quantity && !unavailable"
        class="rounded-lg border border-default/70 bg-default/40 px-3 py-2 font-display text-sm font-medium text-highlighted tabular-nums"
      >{{ quantity }}</div>
      <p class="text-sm leading-6 text-muted">{{ description }}</p>
      <div v-if="isMedia && !unavailable" class="space-y-1 border-t border-default/40 pt-2">
        <button
          type="button"
          class="flex w-full items-center justify-between gap-2 rounded py-1 text-sm font-medium text-muted transition-colors hover:text-default"
          @click="howToFreeOpen = !howToFreeOpen"
        >
          How to free space
          <UIcon
            :name="howToFreeOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
            class="size-4 shrink-0 text-muted"
          />
        </button>
        <p v-show="howToFreeOpen" class="text-sm leading-6 text-muted">
          Delete media from Journal or My Story entries. Storage is freed once the removal completes.
        </p>
      </div>
    </div>
  </DefineBody>
  <DefineActions>
    <div class="flex w-full flex-wrap items-center gap-2" :class="context?.isPro ? 'justify-end' : 'justify-between'">
      <UButton v-if="!context?.isPro" color="neutral" variant="ghost" @click="emit('close')">{{ dismissLabel }}</UButton>
      <div class="flex items-center gap-2">
        <UButton v-if="context && !unavailable && !context.isPro" color="neutral" variant="outline" @click="emit('free')">{{ freeLabel }}</UButton>
        <UButton v-if="unavailable" icon="i-lucide-refresh-cw" @click="emit('retry')">Try again</UButton>
        <UButton v-else-if="context && !context.isPro" icon="i-lucide-crown" @click="emit('details')">View Pro</UButton>
        <UButton v-if="context?.isPro" color="neutral" variant="outline" @click="emit('close')">Close</UButton>
      </div>
    </div>
  </DefineActions>
  <MobileBottomSheet
    v-if="useMobileShell" :open="open" :title="title" :layer="120" :avoid-tab-bar="false"
    @update:open="(value) => { if (!value) emit('close'); }"
  >
    <Body />
    <template #footer><Actions /></template>
  </MobileBottomSheet>
  <UModal
    v-else :open="open" :title="title"
    :ui="{ overlay: 'z-[130]', content: 'z-[131] w-[calc(100vw-2rem)] max-w-lg', body: 'p-5', footer: 'p-4' }"
    @update:open="(value) => { if (!value) emit('close'); }"
  >
    <template #body><Body /></template>
    <template #footer><Actions /></template>
  </UModal>
</template>
