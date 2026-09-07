<script setup lang="ts">
import { ref, computed } from 'vue';
import { useBilling } from '~~/app/composables/useBilling';
import type { BillingCadence } from '~~/lib/domain/billing';

const props = withDefaults(
  defineProps<{
    open: boolean;
    reason?: 'active_habits' | 'story_items' | 'storage_bytes' | 'reminder_schedules' | string | null;
  }>(),
  {
    reason: null
  }
);

const emit = defineEmits<{
  'update:open': [value: boolean];
  close: [];
  success: [];
}>();

const { isPro, isPurchasing, isRestoring, error, purchase, restorePurchases } = useBilling();

const cadence = ref<BillingCadence>('annual');
const purchaseError = ref<string | null>(null);

const reasonMessage = computed(() => {
  switch (props.reason) {
    case 'active_habits':
      return 'You’ve reached the limit of 3 active habits on the Free plan. Upgrade to Pro for up to 200 active habits.';
    case 'story_items':
      return 'You’ve reached the limit of 8 story items on the Free plan. Upgrade to Pro for up to 5,000 story items.';
    case 'storage_bytes':
      return 'You’ve reached your 250 MB media storage allowance. Upgrade to Pro for 10 GB of photo & video storage.';
    case 'reminder_schedules':
      return 'Custom and per-habit reminders require Pro. Free includes one daily check-in.';
    default:
      return null;
  }
});

async function handlePurchase() {
  purchaseError.value = null;
  try {
    const result = await purchase(cadence.value);
    if (result?.isPro) {
      emit('success');
      emit('update:open', false);
      emit('close');
    }
  } catch (err: any) {
    purchaseError.value = err?.message || 'Subscription could not be completed';
  }
}

async function handleRestore() {
  purchaseError.value = null;
  try {
    const result = await restorePurchases();
    if (result?.isPro) {
      emit('success');
      emit('update:open', false);
      emit('close');
    } else {
      purchaseError.value = 'No active Pro subscription found for this account.';
    }
  } catch (err: any) {
    purchaseError.value = err?.message || 'Failed to restore purchases';
  }
}
</script>

<template>
  <UModal
    :open="open"
    title="Upgrade to Pro"
    :ui="{
      content: 'w-[calc(100vw-2rem)] max-w-lg border-0 ring-0 shadow-2xl rounded-2xl overflow-hidden bg-[var(--ui-bg)]',
      header: 'p-5 border-b border-[var(--ui-border)]',
      body: 'p-6 space-y-6',
      footer: 'p-4 border-t border-[var(--ui-border)] bg-[var(--ui-bg-subtle)]'
    }"
    @update:open="(val) => { emit('update:open', val); if (!val) emit('close'); }"
  >
    <template #body>
      <!-- Contextual banner if triggered by a limit -->
      <div
        v-if="reasonMessage"
        class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3.5 text-xs text-amber-800 dark:text-amber-200"
      >
        <div class="flex items-start gap-2.5">
          <UIcon name="i-lucide-alert-circle" class="size-4 shrink-0 text-amber-600 dark:text-amber-400 mt-0.5" />
          <span>{{ reasonMessage }}</span>
        </div>
      </div>

      <!-- Value Proposition Header -->
      <div class="text-center space-y-1.5">
        <h3 class="font-display text-2xl font-bold tracking-tight text-[var(--ui-text-highlighted)]">
          Elevate your daily rhythm
        </h3>
        <p class="text-sm text-[var(--ui-text-muted)] max-w-md mx-auto">
          Expand your capacity for habits, memories, media storage, and mindful reminders.
        </p>
      </div>

      <!-- Feature Comparison -->
      <div class="rounded-xl border border-[var(--ui-border)] divide-y divide-[var(--ui-border)] overflow-hidden text-xs">
        <div class="grid grid-cols-[1.2fr_1fr_1fr] bg-[var(--ui-bg-muted)] p-2.5 font-semibold text-[var(--ui-text-muted)]">
          <span>Feature</span>
          <span class="text-center">Free</span>
          <span class="text-center text-[var(--ui-primary)] font-bold">Pro</span>
        </div>
        <div class="grid grid-cols-[1.2fr_1fr_1fr] p-2.5 items-center">
          <span class="font-medium text-[var(--ui-text-highlighted)]">Active Habits</span>
          <span class="text-center text-[var(--ui-text-muted)]">3</span>
          <span class="text-center font-semibold text-[var(--ui-text-highlighted)]">200</span>
        </div>
        <div class="grid grid-cols-[1.2fr_1fr_1fr] p-2.5 items-center">
          <span class="font-medium text-[var(--ui-text-highlighted)]">Story Items</span>
          <span class="text-center text-[var(--ui-text-muted)]">8</span>
          <span class="text-center font-semibold text-[var(--ui-text-highlighted)]">5,000</span>
        </div>
        <div class="grid grid-cols-[1.2fr_1fr_1fr] p-2.5 items-center">
          <span class="font-medium text-[var(--ui-text-highlighted)]">Media Storage</span>
          <span class="text-center text-[var(--ui-text-muted)]">250 MB</span>
          <span class="text-center font-semibold text-[var(--ui-text-highlighted)]">10 GB</span>
        </div>
        <div class="grid grid-cols-[1.2fr_1fr_1fr] p-2.5 items-center">
          <span class="font-medium text-[var(--ui-text-highlighted)]">Reminders</span>
          <span class="text-center text-[var(--ui-text-muted)]">1 daily</span>
          <span class="text-center font-semibold text-[var(--ui-text-highlighted)]">5 general + 20 habit</span>
        </div>
      </div>

      <!-- Cadence Selector -->
      <div class="grid grid-cols-2 gap-3">
        <button
          type="button"
          class="relative flex flex-col p-3.5 rounded-xl border text-left transition-all"
          :class="cadence === 'annual'
            ? 'border-[var(--ui-primary)] bg-[var(--ui-primary)]/5 ring-2 ring-[var(--ui-primary)]/20'
            : 'border-[var(--ui-border)] hover:border-[var(--ui-border-accented)]'"
          @click="cadence = 'annual'"
        >
          <span class="absolute -top-2.5 right-2.5 rounded-full bg-[var(--ui-primary)] px-2 py-0.5 text-[10px] font-bold text-[var(--ui-primary-foreground)]">
            SAVE 48%
          </span>
          <span class="font-bold text-sm text-[var(--ui-text-highlighted)]">Annual</span>
          <span class="text-lg font-extrabold text-[var(--ui-text-highlighted)] mt-1">$49.99<span class="text-xs font-normal text-[var(--ui-text-muted)]">/yr</span></span>
          <span class="text-[11px] text-[var(--ui-text-muted)] mt-0.5">~$4.16 per month</span>
        </button>

        <button
          type="button"
          class="flex flex-col p-3.5 rounded-xl border text-left transition-all"
          :class="cadence === 'monthly'
            ? 'border-[var(--ui-primary)] bg-[var(--ui-primary)]/5 ring-2 ring-[var(--ui-primary)]/20'
            : 'border-[var(--ui-border)] hover:border-[var(--ui-border-accented)]'"
          @click="cadence = 'monthly'"
        >
          <span class="font-bold text-sm text-[var(--ui-text-highlighted)]">Monthly</span>
          <span class="text-lg font-extrabold text-[var(--ui-text-highlighted)] mt-1">$7.99<span class="text-xs font-normal text-[var(--ui-text-muted)]">/mo</span></span>
          <span class="text-[11px] text-[var(--ui-text-muted)] mt-0.5">Billed monthly</span>
        </button>
      </div>

      <!-- Error banner if any -->
      <div v-if="purchaseError || error" class="text-xs text-red-500 dark:text-red-400 text-center">
        {{ purchaseError || error }}
      </div>

      <!-- Action buttons -->
      <div class="space-y-2">
        <UButton
          color="primary"
          size="lg"
          block
          :loading="isPurchasing"
          @click="handlePurchase"
        >
          {{ isPro ? 'Update Subscription' : `Upgrade to Pro (${cadence === 'annual' ? '$49.99/yr' : '$7.99/mo'})` }}
        </UButton>

        <div class="flex items-center justify-between text-xs text-[var(--ui-text-muted)] pt-1">
          <button
            type="button"
            class="hover:underline text-[var(--ui-text-muted)] disabled:opacity-50"
            :disabled="isRestoring"
            @click="handleRestore"
          >
            {{ isRestoring ? 'Restoring...' : 'Restore purchases' }}
          </button>
          <span>Cancel anytime</span>
        </div>
      </div>
    </template>
  </UModal>
</template>
