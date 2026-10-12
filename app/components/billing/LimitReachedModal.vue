<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core';
import { appIcons } from '~/utils/appIcons';
import { formatBytes, PLAN_LIMITS } from '~~/lib/domain/billing';
import type { LimitContext } from '~/composables/useBillingPaywall';

const props = defineProps<{
  open: boolean;
  unavailable: boolean;
  context: LimitContext | null;
}>();
const emit = defineEmits<{ close: []; details: []; free: []; retry: []; 'after:leave': [] }>();
const { useMobileShell } = useMobileShellRuntime();
useMobileOverlayBack(computed(() => useMobileShell.value && props.open), () => emit('close'));
const [DefineBody, Body] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();

// Keep the visible contents intact while the surface animates out. Billing
// clears its context immediately on dismissal, before the leave transition ends.
const context = shallowRef(props.context);
const unavailable = ref(props.unavailable);
watch(() => [props.open, props.context, props.unavailable] as const, ([isOpen, currentContext, isUnavailable]) => {
  if (!isOpen) return;
  context.value = currentContext;
  unavailable.value = isUnavailable;
}, { immediate: true });

const isMedia = computed(() => context.value?.resource === 'storage_bytes');

const title = computed(() => {
  if (unavailable.value) return 'Plan check unavailable';
  return 'Plan limit reached';
});

const resourceInfo = computed(() => {
  if (!context.value) {
    return {
      icon: 'i-lucide-alert-circle',
      title: 'Plan limit',
      allowance: 'Free plan',
      ratio: '—',
      statusLabel: 'At limit',
      isAboveLimit: false
    };
  }

  const { resource, action, used, limit, requestedDelta } = context.value;

  if (resource === 'active_habits') {
    const isAbove = used > limit;
    return {
      icon: appIcons.habits,
      title: 'Active habits',
      allowance: `Free plan includes ${limit}`,
      ratio: `${used} / ${limit}`,
      statusLabel: isAbove ? 'Above limit' : 'At limit',
      isAboveLimit: isAbove
    };
  }

  if (resource === 'story_items') {
    const ifAdded = action === 'guided_story';
    const displayedTotal = used + (ifAdded ? requestedDelta : 0);
    const isAbove = displayedTotal > limit;
    return {
      icon: appIcons.story,
      title: 'Story items (Memories + Phases)',
      allowance: `Free plan includes ${limit}`,
      ratio: `${displayedTotal} / ${limit}`,
      statusLabel: ifAdded ? 'If added' : isAbove ? 'Above limit' : 'At limit',
      isAboveLimit: isAbove
    };
  }

  if (resource === 'storage_bytes') {
    const formatBytes = (bytes: number) => {
      if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
      return `${Math.ceil(bytes / 1_000_000)} MB`;
    };
    const formatValueOnly = (bytes: number) => {
      if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)}`;
      return `${Math.ceil(bytes / 1_000_000)}`;
    };
    const isAbove = used > limit;
    return {
      icon: appIcons.media,
      title: 'Media storage',
      allowance: `Free plan includes ${formatBytes(limit)}`,
      ratio: `${formatValueOnly(used)} / ${formatBytes(limit)}`,
      statusLabel: isAbove ? 'Above limit' : 'At limit',
      isAboveLimit: isAbove
    };
  }

  if (action === 'advanced_reminder') {
    return {
      icon: 'i-lucide-bell',
      title: 'Reminder schedules',
      allowance: 'Free plan includes 1 daily check-in',
      ratio: 'Pro',
      statusLabel: 'At limit',
      isAboveLimit: false
    };
  }

  const isAbove = used > limit;
  return {
    icon: 'i-lucide-bell',
    title: 'Reminder schedules',
    allowance: `Free plan includes ${limit}`,
    ratio: `${used} / ${limit}`,
    statusLabel: isAbove ? 'Above limit' : 'At limit',
    isAboveLimit: isAbove
  };
});

const description = computed(() => {
  if (unavailable.value) {
    return 'Could not verify your plan. Your work is safe — please try again in a moment.';
  }
  if (!context.value) return '';

  if (context.value.isPro) {
    return 'This account has reached its capacity limit. Archive or delete items to make space.';
  }

  const { resource, action } = context.value;

  if (resource === 'active_habits') {
    return 'Free includes 3 active habits. Upgrade to Pro for unlimited habits, or archive inactive ones to make room.';
  }

  if (action === 'guided_story') {
    const count = context.value.requestedDelta;
    return `Adding ${count} selected ${count === 1 ? 'item' : 'items'} would exceed the Free plan allowance. Upgrade to Pro to import everything, or choose fewer items.`;
  }

  if (resource === 'story_items') {
    return 'Free includes 8 memories and phases. Upgrade to Pro for more, or remove earlier items.';
  }

  if (resource === 'storage_bytes') {
    return `Free includes ${formatBytes(PLAN_LIMITS.free.maxStorageBytes)} of media storage. Upgrade to Pro for ${formatBytes(PLAN_LIMITS.pro.maxStorageBytes)}, or delete existing media to free space.`;
  }

  if (action === 'advanced_reminder') {
    return 'This reminder is not available on the Free plan. Free includes one daily check-in and a reminder for every active habit.';
  }

  return 'Free includes one reminder schedule. Upgrade to Pro for more, or manage existing ones in Settings.';
});

const descriptionLines = computed(() => {
  const value = description.value;
  if (!value.startsWith('Free includes ') && !(context.value?.action === 'guided_story' && !unavailable.value && !context.value.isPro)) {
    return { summary: value, guidance: null };
  }

  const sentenceEnd = value.indexOf('. ');
  if (sentenceEnd === -1) {
    return { summary: value, guidance: null };
  }

  return {
    summary: value.slice(0, sentenceEnd + 1),
    guidance: value.slice(sentenceEnd + 2)
  };
});

const freeLabel = computed(() => {
  if (context.value?.resource === 'active_habits') return 'Manage habits';
  if (context.value?.action === 'guided_story') return 'Adjust selection';
  if (context.value?.resource === 'story_items') return 'Back to My Story';
  if (isMedia.value) return 'Back to entry';
  if (context.value?.action === 'advanced_reminder') return 'Use daily check-in';
  return 'Manage reminders';
});

const howToFreeOpen = ref(false);
function afterLeave() {
  if (!props.open) {
    context.value = null;
    unavailable.value = false;
  }
  emit('after:leave');
}
</script>

<template>
  <DefineBody>
    <div class="space-y-4">
      <!-- Unavailable state banner -->
      <div v-if="unavailable" class="flex items-center gap-3 rounded-card border border-default/60 bg-elevated/70 p-4">
        <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-warning/10 text-warning">
          <UIcon name="i-lucide-circle-alert" class="size-4.5" />
        </div>
        <div class="min-w-0">
          <div class="text-sm font-semibold text-highlighted">Plan check unavailable</div>
          <div class="text-xs text-muted">Your plan could not be verified right now.</div>
        </div>
      </div>

      <!-- Resource Limit Status Card -->
      <div v-else-if="context" class="flex items-stretch justify-between gap-3.5 rounded-card border border-default/60 bg-elevated/70 p-3.5">
        <div class="flex items-center gap-3 min-w-0 flex-1">
          <div class="flex size-10 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <UIcon :name="resourceInfo.icon" class="size-5" />
          </div>
          <div class="min-w-0">
            <div class="break-words text-sm font-semibold leading-snug text-highlighted">{{ resourceInfo.title }}</div>
          </div>
        </div>

        <div class="flex flex-col items-end justify-center shrink-0 min-w-16 text-right">
          <div class="font-display text-base sm:text-lg font-bold text-warning tabular-nums leading-none">
            {{ resourceInfo.ratio }}
          </div>
          <span class="mt-1 text-caption font-semibold text-warning leading-none">
            {{ resourceInfo.statusLabel }}
          </span>
        </div>
      </div>

      <!-- Explanatory body text -->
      <p class="text-sm leading-relaxed text-muted">
        <span>{{ descriptionLines.summary }}</span>
        <span v-if="descriptionLines.guidance" class="mt-1 block">{{ descriptionLines.guidance }}</span>
      </p>

      <!-- Media cleanup helper -->
      <div v-if="isMedia && !unavailable" class="space-y-1.5 rounded-card border border-default/60 bg-elevated/70 p-3.5">
        <button
          type="button"
          class="flex w-full items-center justify-between gap-2 text-sm font-semibold text-highlighted transition-colors hover:text-primary"
          @click="howToFreeOpen = !howToFreeOpen"
        >
          <span class="flex items-center gap-1.5">
            <UIcon name="i-lucide-info" class="size-4 text-muted" />
            <span>How to free up media space</span>
          </span>
          <UIcon
            :name="howToFreeOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
            class="size-4 text-muted"
          />
        </button>
        <p v-show="howToFreeOpen" class="text-sm leading-relaxed text-muted pt-1">
          Delete photos or videos from Journal entries or My Story timeline cards. Space is freed immediately once the item is deleted.
        </p>
      </div>
    </div>
  </DefineBody>
  <DefineActions>
    <div v-if="useMobileShell" class="flex w-full flex-col items-stretch gap-2">
      <UButton
        v-if="context && !unavailable && !context.isPro"
        color="neutral"
        variant="outline"
        block
        class="min-h-11 rounded-full"
        @click="emit('free')"
      >
        {{ freeLabel }}
      </UButton>
      <UButton
        v-if="unavailable"
        icon="i-lucide-refresh-cw"
        variant="solid"
        block
        class="min-h-11 rounded-full"
        @click="emit('retry')"
      >
        Try again
      </UButton>
      <UButton
        v-else-if="context && !context.isPro"
        icon="i-lucide-crown"
        variant="solid"
        block
        class="min-h-11 rounded-full"
        @click="emit('details')"
      >
        View Pro
      </UButton>
    </div>
    <div v-else class="flex w-full flex-wrap items-center justify-end gap-2">
      <AppButton
        v-if="context && !unavailable && !context.isPro"
        tone="secondary"
        @click="emit('free')"
      >
        {{ freeLabel }}
      </AppButton>
      <AppButton
        v-if="unavailable"
        icon="i-lucide-refresh-cw"
        @click="emit('retry')"
      >
        Try again
      </AppButton>
      <AppButton
        v-else-if="context && !context.isPro"
        icon="i-lucide-crown"
        @click="emit('details')"
      >
        View Pro
      </AppButton>
      <AppButton
        v-if="context?.isPro"
        tone="secondary"
        @click="emit('close')"
      >
        Close
      </AppButton>
    </div>
  </DefineActions>
  <UModal
    v-if="useMobileShell" :open="open" :title="title" :close="false"
    :ui="{
      overlay: 'z-[120]',
      content: 'z-[121] w-[min(calc(100vw-2rem),27rem)] max-w-none max-h-[calc(100dvh-var(--native-safe-area-top)-var(--native-safe-area-bottom)-2rem)] rounded-[var(--mobile-surface-radius)]',
      header: 'min-w-0 p-4 pb-3',
      wrapper: 'min-w-0 flex-1',
      title: 'flex min-w-0 items-center gap-2 font-display text-base font-semibold leading-snug text-highlighted',
      body: 'min-h-0 overflow-y-auto overscroll-contain px-4 py-3',
      footer: 'p-4 pt-3'
    }"
    @update:open="(value) => { if (!value) emit('close'); }"
    @after:leave="afterLeave"
  >
    <template #title>
      <UIcon
        :name="unavailable ? 'i-lucide-circle-alert' : 'i-solar-speedometer-max-linear'"
        class="size-5 shrink-0 text-warning"
        aria-hidden="true"
      />
      <span class="min-w-0 break-words">{{ title }}</span>
    </template>
    <template #actions>
      <UButton color="error" variant="soft" square icon="i-lucide-x" class="mobile-icon-button mobile-icon-button--close shrink-0" aria-label="Close plan limit" @click="emit('close')" />
    </template>
    <template #body><Body /></template>
    <template v-if="!context?.isPro" #footer><Actions /></template>
  </UModal>
  <UModal
    v-else :open="open" :title="title" :close="{ color: 'error', variant: 'ghost' }"
    :ui="{
      overlay: 'z-[130]',
      content: 'z-[131] w-[calc(100vw-2rem)] max-w-lg',
      title: 'flex items-center gap-2 text-base font-semibold text-highlighted'
    }"
    @update:open="(value) => { if (!value) emit('close'); }"
    @after:leave="afterLeave"
  >
    <template #title>
      <UIcon
        :name="unavailable ? 'i-lucide-circle-alert' : 'i-solar-speedometer-max-linear'"
        class="size-5 shrink-0 text-warning"
      />
      <span class="leading-none">{{ title }}</span>
    </template>
    <template #body><Body /></template>
    <template #footer><Actions /></template>
  </UModal>
</template>
