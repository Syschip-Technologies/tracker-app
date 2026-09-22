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
  if (props.context?.isPro) return 'This account is at its capacity';
  if (props.context?.action === 'create_habit' || props.context?.action === 'restore_habit') return 'Your active habit allowance is full';
  if (props.context?.action === 'guided_story') return 'Choose fewer items or get more room';
  if (props.context?.resource === 'story_items') return 'Your My Story allowance is full';
  if (isMedia.value) return 'There is not enough media space';
  if (props.context?.action === 'advanced_reminder') return 'Make reminders fit your routine';
  return 'Your reminder allowance is full';
});
const quantity = computed(() => {
  if (!props.context || props.context.action === 'advanced_reminder') return null;
  const { used, limit, requestedDelta } = props.context;
  if (isMedia.value) {
    const format = (bytes: number) => bytes >= 1_000_000_000
      ? `${(bytes / 1_000_000_000).toFixed(1)} GB` : `${Math.ceil(bytes / 1_000_000)} MB`;
    return `${format(used)} used of ${format(limit)} · ${format(requestedDelta)} needed for this upload`;
  }
  const noun = props.context.resource === 'active_habits' ? 'active habits'
    : props.context.resource === 'story_items' ? 'memories and phases' : 'reminders';
  return `${used} of ${limit} ${noun} · adding ${requestedDelta}`;
});
const description = computed(() => {
  if (props.unavailable) return 'Your plan could not be verified right now. Your work is still here. Try again when your connection is stable.';
  if (!props.context) return '';
  if (props.context.isPro) return 'You have reached this account’s capacity. Remove or archive an existing item to make room.';
  if (props.context.resource === 'active_habits') return `Archive ${reduction.value} ${reduction.value === 1 ? 'habit' : 'habits'} to make room, or get more active habits with Pro. Your history stays available.`;
  if (props.context.action === 'guided_story') return `Your selected items exceed the available space by ${reduction.value}. All proposals remain in your review while you decide.`;
  if (props.context.resource === 'story_items') return 'Memories and phases share one allowance. Pro makes room for more of your story.';
  if (isMedia.value) return 'Photos, videos, previews and uploads in progress count toward storage. Pro includes 10 GB.';
  if (props.context.action === 'advanced_reminder') return 'Pro adds custom, Weekly Review and per-habit reminders. Free includes one daily check-in.';
  return 'Pro allows more reminders. Existing reminders can be reviewed in Settings.';
});
const freeLabel = computed(() => {
  if (props.context?.resource === 'active_habits') return 'Manage habits';
  if (props.context?.action === 'guided_story') return 'Choose items';
  if (props.context?.resource === 'story_items') return 'Back to My Story';
  if (isMedia.value) return 'Back to entry';
  if (props.context?.action === 'advanced_reminder') return 'Use daily check-in';
  return 'Manage reminders';
});
</script>

<template>
  <DefineBody>
    <div class="space-y-4 py-2">
      <p v-if="quantity && !unavailable" class="text-sm font-semibold tabular-nums text-highlighted">{{ quantity }}</p>
      <p class="text-sm leading-6 text-muted">{{ description }}</p>
      <details v-if="isMedia && !unavailable" class="text-sm text-muted">
        <summary class="min-h-11 cursor-pointer py-2 font-medium">How to free space</summary>
        <p>Remove media you no longer need from Journal or My Story. Space becomes available after the removal finishes.</p>
      </details>
    </div>
  </DefineBody>
  <DefineActions>
    <div class="flex w-full flex-col gap-2">
      <UButton v-if="unavailable" block size="lg" @click="emit('retry')">Try again</UButton>
      <UButton v-else-if="context && !context.isPro" block size="lg" @click="emit('details')">View Pro</UButton>
      <UButton v-if="context && !unavailable" block color="neutral" variant="outline" size="lg" @click="emit('free')">{{ freeLabel }}</UButton>
      <UButton block color="neutral" variant="ghost" class="min-h-11" @click="emit('close')">{{ context?.action === 'guided_story' ? 'Back to review' : 'Not now' }}</UButton>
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
