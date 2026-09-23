<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core';
import { useBilling } from '~~/app/composables/useBilling';
import type { BillingCadence } from '~~/lib/domain/billing';

const props = defineProps<{ open: boolean; reason?: string | null; trigger?: 'contextual' | 'acquisition' | 'settings' }>();
const emit = defineEmits<{ 'update:open': [value: boolean]; close: []; success: [] }>();
const { useMobileShell } = useMobileShellRuntime();
const { status, isPro, offers, isLoading, isCatalogLoading, isPurchasing, isRestoring, pendingPurchase,
  canPurchase, channel, error, loadOffers, purchase, restorePurchases, fetchStatus, manageSubscription } = useBilling();
const cadence = ref<BillingCadence>('annual');
const whatsFreeOpen = ref(false);
const selected = computed(() => offers.value.find((offer) => offer.cadence === cadence.value));
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]);
const busy = computed(() => isPurchasing.value || isRestoring.value);
const purchaseEnabled = computed(() => status.value?.purchaseChannels[channel].enabled ?? false);
const [DefineContent, Content] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();
const analytics = useAnalytics();
const trigger = computed(() => props.trigger ?? (props.reason ? 'contextual' : 'acquisition'));
let viewed = false;
const usageLimits = computed(() => {
  const usage = status.value?.usage;
  if (!usage) return [];

  const formatBytes = (bytes: number) => {
    if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
    return `${Math.ceil(bytes / 1_000_000)} MB`;
  };

  const habitsAtLimit = usage.activeHabits.used >= usage.activeHabits.limit;
  const storyAtLimit = usage.storyItems.used >= usage.storyItems.limit;
  const storageAtLimit = usage.storageBytes.totalChargedBytes >= usage.storageBytes.limitBytes;
  const remindersAtLimit = usage.reminderSchedules.accountSchedulesUsed >= usage.reminderSchedules.accountSchedulesLimit;

  return [
    {
      label: 'Active habits',
      icon: 'i-lucide-circle-check-big',
      used: `${usage.activeHabits.used} / ${usage.activeHabits.limit}`,
      isAtOrNear: habitsAtLimit || usage.activeHabits.isApproachingQuota || props.reason === 'active_habits',
    },
    {
      label: 'Story items',
      icon: 'i-lucide-milestone',
      used: `${usage.storyItems.used} / ${usage.storyItems.limit}`,
      isAtOrNear: storyAtLimit || usage.storyItems.isApproachingQuota || props.reason === 'story_items',
    },
    {
      label: 'Media storage',
      icon: 'i-lucide-image',
      used: `${formatBytes(usage.storageBytes.totalChargedBytes)} / ${formatBytes(usage.storageBytes.limitBytes)}`,
      isAtOrNear: storageAtLimit || usage.storageBytes.isApproachingQuota || props.reason === 'storage_bytes',
    },
    {
      label: 'Reminders',
      icon: 'i-lucide-bell',
      used: `${usage.reminderSchedules.accountSchedulesUsed} / ${usage.reminderSchedules.accountSchedulesLimit}`,
      isAtOrNear: remindersAtLimit || props.reason === 'reminder_schedules',
    },
  ];
});
function dismiss() {
  analytics.capture('paywall_dismissed', { trigger: trigger.value,
    resource: props.reason ?? null, platform: channel });
  emit('update:open', false);
  emit('close');
}
watch(() => props.open, (open) => {
  if (!open) { viewed = false; return; }
  cadence.value = 'annual';
  if (!viewed) {
    viewed = true;
    analytics.capture('paywall_viewed', { trigger: trigger.value,
      resource: props.reason ?? null, platform: channel });
  }
  if (status.value) {
    if (purchaseEnabled.value) void loadOffers();
  } else {
    void fetchStatus().then(() => { if (purchaseEnabled.value) void loadOffers(); }).catch(() => undefined);
  }
}, { immediate: true });
watch(cadence, (value) => {
  const offer = offers.value.find((item) => item.cadence === value);
  analytics.capture('billing_plan_selected', { cadence: value, product_id: offer?.productId,
    offering_id: offer?.offeringId, eligible_trial: Boolean(offer?.trial), platform: channel });
});

async function complete(action: () => Promise<unknown>) {
  try {
    await action();
    if (isPro.value) {
      if (props.reason) analytics.capture('quota_upgrade_converted', { resource: props.reason, platform: channel });
      emit('success');
      emit('update:open', false);
    }
  } catch { /* The shared account-scoped model owns actionable feedback. */ }
}
</script>

<template>
  <DefineContent>
    <div class="space-y-4">
      <!-- Subsection: Current Limits (shows all relevant limits, warning color on at/near limit, normal on others) -->
      <div v-if="usageLimits.length" class="space-y-2 rounded-xl border border-default/60 bg-default/40 p-3.5">
        <div class="flex items-center justify-between text-xs font-semibold text-highlighted">
          <span class="flex items-center gap-1.5">
            <UIcon name="i-solar-speedometer-max-linear" class="size-4 text-warning" />
            <span>Plan usage limits</span>
          </span>
          <span class="text-[11px] font-normal text-muted">Pro unlocks all limits</span>
        </div>
        <div class="grid grid-cols-2 gap-2 pt-0.5">
          <div
            v-for="item in usageLimits"
            :key="item.label"
            class="flex items-center justify-between rounded-lg border px-2.5 py-1.5 text-xs"
            :class="item.isAtOrNear ? 'border-warning/30 bg-warning/5' : 'border-default/40 bg-default/30'"
          >
            <div class="flex items-center gap-1.5 min-w-0">
              <UIcon :name="item.icon" class="size-3.5 shrink-0" :class="item.isAtOrNear ? 'text-warning' : 'text-muted'" />
              <span class="truncate" :class="item.isAtOrNear ? 'text-highlighted font-medium' : 'text-muted'">{{ item.label }}</span>
            </div>
            <span
              class="font-display font-semibold tabular-nums shrink-0 ml-1.5"
              :class="item.isAtOrNear ? 'text-warning font-bold' : 'text-muted'"
            >
              {{ item.used }}
            </span>
          </div>
        </div>
      </div>

      <!-- Subsection: Subscription Plans -->
      <div v-if="isCatalogLoading || (!status && isLoading)" class="space-y-3" role="status" aria-label="Loading subscription prices">
        <USkeleton class="h-20 w-full rounded-xl" /><USkeleton class="h-20 w-full rounded-xl" />
      </div>
      <p v-else-if="!status" class="text-sm text-muted">Your plan details could not be loaded. Check your connection and try again.</p>
      <p v-else-if="!purchaseEnabled && !isPro" class="text-sm text-muted">Upgrading is not available on this platform yet. You can continue with Free.</p>
      <fieldset v-else-if="!isPro && offers.length && !pendingPurchase" class="space-y-2.5" :disabled="busy">
        <legend class="sr-only">Choose a subscription</legend>
        <label
          v-for="offer in offers" :key="offer.cadence"
          class="flex min-h-14 cursor-pointer items-start gap-3 rounded-xl border border-default p-3.5 transition-colors"
          :class="cadence === offer.cadence ? 'border-primary/50 bg-elevated shadow-xs' : 'bg-default/50 hover:bg-default'">
          <input v-model="cadence" type="radio" name="billing-cadence" :value="offer.cadence" class="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--ui-primary)]">
          <span class="min-w-0 flex-1 space-y-0.5">
            <span class="flex items-center justify-between">
              <span class="font-semibold text-highlighted text-sm">{{ offer.cadence === 'annual' ? 'Annual plan' : 'Monthly plan' }}</span>
              <UBadge v-if="offer.cadence === 'annual'" color="primary" variant="subtle" size="xs">Best value</UBadge>
            </span>
            <span class="block text-base font-bold text-highlighted font-display break-words">{{ offer.price }} / {{ offer.cadence === 'annual' ? 'year' : 'month' }}</span>
            <span v-if="offer.trial" class="block text-xs text-muted">{{ offer.trial }} free, then {{ offer.price }} per {{ offer.cadence === 'annual' ? 'year' : 'month' }}.</span>
          </span>
        </label>
      </fieldset>

      <!-- Subsection: What's included with Pro -->
      <div class="space-y-1.5 rounded-xl border border-default/50 bg-default/30 p-3">
        <div class="text-xs font-semibold text-highlighted pb-1">Included with Pro</div>
        <div class="space-y-1.5 text-xs text-muted">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-3.5 shrink-0 text-primary" />
            <span>More active habits, memories, and phases</span>
          </div>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-3.5 shrink-0 text-primary" />
            <span>10 GB cloud storage for photos, videos and previews</span>
          </div>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-3.5 shrink-0 text-primary" />
            <span>Custom, per-habit, and Weekly Review reminders</span>
          </div>
        </div>
      </div>

      <!-- Subsection: Details & Disclosures -->
      <div class="space-y-2">
        <div class="space-y-1 rounded-lg border border-default/40 bg-muted/20 px-3 py-2">
          <button
            type="button"
            class="flex w-full items-center justify-between gap-2 text-xs font-medium text-muted transition-colors hover:text-default"
            @click="whatsFreeOpen = !whatsFreeOpen"
          >
            <span>What stays Free?</span>
            <UIcon
              :name="whatsFreeOpen ? 'i-lucide-chevron-up' : 'i-lucide-chevron-down'"
              class="size-3.5 shrink-0 text-muted"
            />
          </button>
          <p v-show="whatsFreeOpen" class="text-xs text-muted leading-relaxed pt-1">
            Unlimited text journaling, reading & exporting history, 3 active habits, 8 memories/phases, 250 MB media, and 1 daily check-in. Downgrading never removes existing data.
          </p>
        </div>

        <p v-if="selected && !isPro" class="text-[11px] text-muted">
          {{ selected.trial ? 'Payment method required for trial. ' : '' }}Renews at {{ selected.price }} / {{ cadence === 'annual' ? 'year' : 'month' }} unless cancelled.
        </p>
        <p v-if="error" role="status" class="text-xs text-error">{{ error }}</p>

        <!-- Terms and Privacy moved to the right -->
        <div class="flex flex-wrap justify-end gap-3.5 border-t border-default/40 pt-2 text-xs text-muted">
          <NuxtLink to="/terms" class="underline underline-offset-2 hover:text-default transition-colors">Terms of Service</NuxtLink>
          <NuxtLink to="/privacy" class="underline underline-offset-2 hover:text-default transition-colors">Privacy Policy</NuxtLink>
        </div>
      </div>
    </div>
  </DefineContent>
  <DefineActions>
    <div class="w-full space-y-3">
      <UButton
        v-if="!isPro && !pendingPurchase && purchaseEnabled" block size="lg" variant="solid" :loading="isPurchasing"
        :disabled="!canPurchase || !selected" @click="complete(() => purchase(cadence))">
        {{ selected?.trial ? 'Start free trial' : 'Subscribe' }}
      </UButton>
      <div v-if="sources.length || pendingPurchase || status?.accessStatus === 'verification_unavailable' || !status || (purchaseEnabled && !offers.length && !isPro && !isCatalogLoading)" class="flex flex-wrap items-center gap-2">
        <UButton v-for="source in sources" :key="source" color="neutral" variant="outline" @click="manageSubscription(source)">
          Manage {{ source === 'apple' ? 'Apple' : source === 'google' ? 'Google Play' : 'Paddle' }}
        </UButton>
        <UButton
          v-if="pendingPurchase || status?.accessStatus === 'verification_unavailable'" variant="outline"
          :loading="isLoading" @click="complete(() => fetchStatus(true))">Refresh purchases</UButton>
        <UButton v-if="!status" variant="outline" :loading="isLoading" @click="() => { void fetchStatus(); }">Try again</UButton>
        <UButton v-if="purchaseEnabled && !offers.length && !isPro && !isCatalogLoading" color="neutral" variant="outline" @click="() => { void loadOffers(); }">Retry loading prices</UButton>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" @click="dismiss">
          {{ trigger === 'acquisition' ? 'Continue with Free' : trigger === 'contextual' ? 'Back to options' : 'Close' }}
        </UButton>
        <UButton
          v-if="purchaseEnabled || pendingPurchase || sources.length"
          color="neutral" variant="ghost" :loading="isRestoring" :disabled="busy"
          @click="complete(restorePurchases)">{{ channel === 'paddle' ? 'Refresh purchases' : 'Restore purchases' }}</UButton>
      </div>
    </div>
  </DefineActions>
  <MobileFullscreenSurface
    v-if="useMobileShell" :open="open" title="All My Days Pro" layer="billing"
    content-class="p-4" @update:open="(value) => { if (!value) dismiss(); }">
    <template #done><span /></template>
    <Content /><template #footer><Actions /></template>
  </MobileFullscreenSurface>
  <UModal
    v-else :open="open" title="All My Days Pro" :ui="{ overlay: 'z-[130]', content: 'z-[131] max-w-lg', body: 'p-5', footer: 'p-4' }"
    @update:open="(value) => { if (!value) dismiss(); }">
    <template #header>
      <div class="flex w-full items-center justify-center gap-2 text-highlighted">
        <UIcon name="i-lucide-crown" class="size-4 text-primary" aria-hidden="true" />
        <span class="font-display text-base font-semibold">All My Days Pro</span>
      </div>
    </template>
    <template #body><Content /></template><template #footer><Actions /></template>
  </UModal>
</template>
