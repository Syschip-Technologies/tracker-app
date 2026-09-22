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
const selected = computed(() => offers.value.find((offer) => offer.cadence === cadence.value));
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]);
const busy = computed(() => isPurchasing.value || isRestoring.value);
const purchaseEnabled = computed(() => status.value?.purchaseChannels[channel].enabled ?? false);
const [DefineContent, Content] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();
const analytics = useAnalytics();
const trigger = computed(() => props.trigger ?? (props.reason ? 'contextual' : 'acquisition'));
let viewed = false;
const reasonMessage = computed(() => {
  const usage = status.value?.usage;
  if (!usage) return null;
  if (props.reason === 'active_habits') return `${usage.activeHabits.used} of ${usage.activeHabits.limit} active habits. Pro gives you room for more.`;
  if (props.reason === 'story_items') return `${usage.storyItems.used} of ${usage.storyItems.limit} Story items. Pro gives you room for more memories and phases.`;
  if (props.reason === 'storage_bytes') return 'Your media allowance is full. Pro includes 10 GB, with previews included.';
  if (props.reason === 'reminder_schedules') return 'Pro adds flexible account and per-habit reminders. Free keeps one daily check-in and optional resurfacing.';
  return null;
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
    <div class="space-y-5">
      <p class="text-base text-muted">Keep a fuller personal history, with room to grow.</p>
      <p v-if="reasonMessage" class="text-sm text-muted">{{ reasonMessage }}</p>
      <div v-if="isCatalogLoading || (!status && isLoading)" class="space-y-3" role="status" aria-label="Loading your plan and subscription prices">
        <USkeleton class="h-24 w-full" /><USkeleton class="h-24 w-full" />
      </div>
      <p v-else-if="!status" class="text-sm text-muted">Your plan details could not be loaded. Check your connection and try again.</p>
      <p v-else-if="!purchaseEnabled && !isPro" class="text-sm text-muted">Upgrading is not available on this platform yet. You can continue with Free and manage your space in the app.</p>
      <fieldset v-else-if="!isPro && offers.length && !pendingPurchase" class="space-y-3" :disabled="busy">
        <legend class="mb-2 text-sm font-semibold">Choose a subscription</legend>
        <label
          v-for="offer in offers" :key="offer.cadence"
          class="flex min-h-16 cursor-pointer items-start gap-3 rounded-xl border border-default p-4"
          :class="cadence === offer.cadence ? 'bg-elevated' : 'bg-default'">
          <input v-model="cadence" type="radio" name="billing-cadence" :value="offer.cadence" class="mt-1 shrink-0 accent-[var(--ui-primary)]">
          <span class="min-w-0 space-y-1">
            <span class="block font-semibold">{{ offer.cadence === 'annual' ? 'Annual' : 'Monthly' }}</span>
            <span class="block text-lg font-semibold break-words">{{ offer.price }} / {{ offer.cadence === 'annual' ? 'year' : 'month' }}</span>
            <span v-if="offer.trial" class="block text-sm text-muted">{{ offer.trial }} free, then {{ offer.price }} per {{ offer.cadence === 'annual' ? 'year' : 'month' }}.</span>
          </span>
        </label>
      </fieldset>
      <ul class="list-disc space-y-1 pl-5 text-base">
        <li>More habits, memories and phases</li><li>10 GB for photos, videos and previews</li><li>Flexible account and per-habit reminders</li>
      </ul>
      <details class="text-sm text-muted">
        <summary class="min-h-11 cursor-pointer py-3 font-semibold">What stays Free?</summary>
        <p>Unlimited text journaling, reading and exporting your history, basic resurfacing, 3 active habits, 8 memories and phases combined, 250 MB media, and one daily check-in reminder. Downgrading never deletes existing history or stops habit logging.</p>
      </details>
      <p v-if="selected && !isPro" class="text-sm text-muted">
        {{ selected.trial ? 'A payment method or store confirmation is required for the trial. ' : '' }}Automatically renews at {{ selected.price }} per {{ cadence === 'annual' ? 'year' : 'month' }} unless cancelled through the purchasing provider. Cancelling keeps access until the paid or trial period ends.
      </p>
      <p v-if="error" role="status" class="text-sm text-muted">{{ error }}</p>
      <div class="flex flex-wrap gap-4 text-sm">
        <NuxtLink to="/terms" class="underline">Terms</NuxtLink><NuxtLink to="/privacy" class="underline">Privacy</NuxtLink>
      </div>
    </div>
  </DefineContent>
  <DefineActions>
    <div class="w-full space-y-2">
      <UButton
        v-if="!isPro && !pendingPurchase && purchaseEnabled" block size="lg" :loading="isPurchasing"
        :disabled="!canPurchase || !selected" @click="complete(() => purchase(cadence))">
        {{ selected?.trial ? 'Start free trial' : 'Subscribe' }}
      </UButton>
      <UButton v-for="source in sources" :key="source" block color="neutral" variant="outline" @click="manageSubscription(source)">
        Manage {{ source === 'apple' ? 'Apple' : source === 'google' ? 'Google Play' : 'Paddle' }} subscription
      </UButton>
      <UButton
        v-if="pendingPurchase || status?.accessStatus === 'verification_unavailable'" block variant="outline"
        :loading="isLoading" @click="complete(() => fetchStatus(true))">Refresh purchases</UButton>
      <UButton v-if="!status" block variant="outline" :loading="isLoading" @click="() => { void fetchStatus(); }">Try again</UButton>
      <UButton v-if="purchaseEnabled && !offers.length && !isPro && !isCatalogLoading" block color="neutral" variant="outline" @click="() => { void loadOffers(); }">Retry loading prices</UButton>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UButton color="neutral" variant="ghost" class="min-h-11" @click="dismiss">{{ trigger === 'acquisition' ? 'Continue with Free' : trigger === 'contextual' ? 'Back to options' : 'Close' }}</UButton>
        <UButton
          v-if="purchaseEnabled || pendingPurchase || sources.length"
          color="neutral" variant="ghost" class="min-h-11" :loading="isRestoring" :disabled="busy"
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
    <template #body><Content /></template><template #footer><Actions /></template>
  </UModal>
</template>
