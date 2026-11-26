<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core';
import { appIcons } from '~/utils/appIcons';
import { useBilling } from '~~/app/composables/useBilling';
import { annualPlanFraming, formatBytes, isUnlimitedCount, PLAN_LIMITS, type BillingCadence } from '~~/lib/domain/billing';
import type { LimitContext } from '~/composables/useBillingPaywall';
import { loadPhoneTools, type PhoneTools } from '~/utils/phoneInput';
import PhoneNumberField from '~/components/billing/PhoneNumberField.vue';
import { INDIAN_STATES, razorpayContact, WEB_CURRENCY_LABELS, webTaxNote, type WebCurrencyCode } from '~~/lib/domain/webBilling';

const props = defineProps<{ open: boolean; reason?: string | null; context?: LimitContext | null; trigger?: 'contextual' | 'acquisition' | 'settings' }>();
const emit = defineEmits<{ 'update:open': [value: boolean]; close: []; back: []; success: []; 'after:leave': [] }>();
const { useMobileShell } = useMobileShellRuntime();
const legalLink = useLegalLink();
const { status, isPro, offers, isLoading, isCatalogLoading, isPurchasing, isRestoring, pendingPurchase,
  canPurchase, channel, error, loadOffers, purchase, restorePurchases, fetchStatus, manageSubscription,
  webOffers, webCurrency, webDetails, applyWebCurrency, canReplaceWebMandate } = useBilling();
// Trial and archived accounts can buy (T0051); a web subscriber in a failed-renewal grace period can switch payment method.
const canBuy = computed(() => !isPro.value || canReplaceWebMandate.value);
const access = useAccessState();
// Web checkout needs the currency, the State for INR (GST) and a phone for renewal notices. Razorpay
// gets the phone prefilled read-only, so it must already be valid: Indian mobile for INR, else +country code.
const showWebForm = computed(() => channel === 'web' && canBuy.value && offers.value.length > 0 && !pendingPurchase.value);
// The server offers the visitor's local currency (first) and USD; with only one, the picker hides.
const currencyItems = computed(() => (webOffers.value?.currencies ?? ['USD'])
  .map(value => ({ label: WEB_CURRENCY_LABELS[value], value })));
const stateItems: Array<{ label: string; value: string }> = INDIAN_STATES.map(state => ({ label: state, value: state }));
const needsState = computed(() => webCurrency.value === 'INR');
const needsPhone = computed(() => Boolean(webCurrency.value && webOffers.value?.requiresPhone[webCurrency.value]));
// The phone is a country picker (flag and dialling code) plus the number typed the local way. The
// country starts at the visitor's (India, locked, for rupee plans: INR needs an Indian mobile) and
// follows a number typed with its own +code. The phone library loads when the web paywall opens.
const phoneTools = shallowRef<PhoneTools | null>(null);
const phoneCountry = computed({
  get: () => webCurrency.value === 'INR' ? 'IN' : webDetails.value.phoneCountry ?? webOffers.value?.suggestedCountry ?? 'US',
  set: (value: string) => { webDetails.value.phoneCountry = value; }
});
const parsedPhone = computed(() => phoneTools.value?.parse(webDetails.value.phone, phoneCountry.value) ?? null);
/** The validated contact checkout sends, or null (Razorpay prefills it read-only). */
const checkoutPhone = computed(() => webCurrency.value && parsedPhone.value
  ? razorpayContact(webCurrency.value, parsedPhone.value.e164) : null);
const phoneValid = computed(() => checkoutPhone.value !== null);
const phonePlaceholder = computed(() => phoneTools.value?.example(phoneCountry.value) ?? '');
const phoneHelp = computed(() => webCurrency.value === 'INR'
  ? 'An Indian mobile number. Your bank sends renewal notices here.'
  : 'Your bank sends renewal notices here.');
const phoneError = computed(() => webDetails.value.phone.trim() && phoneTools.value && !phoneValid.value
  ? webCurrency.value === 'INR' ? 'Enter an Indian mobile number.' : 'Enter a valid mobile number.' : undefined);
const phoneField = useTemplateRef<{ settle: () => void }>('phoneField');
function subscribe() {
  phoneField.value?.settle();
  // Only a checkout that asks for a phone sends one (a provider with a default keeps its default).
  webDetails.value.contact = needsPhone.value ? checkoutPhone.value : null;
  void complete(() => purchase(cadence.value));
}
// A saved or pasted +code number shows as the picker's country plus the local part.
watch([phoneTools, () => webOffers.value], () => {
  if (webDetails.value.phone.trim().startsWith('+')) phoneField.value?.settle();
}, { flush: 'post' });
const webFormValid = computed(() => channel !== 'web'
  || ((!needsState.value || Boolean(webDetails.value.billingState))
    && (!needsPhone.value || phoneValid.value)));
// Small screens keep inputs at 16px so mobile browsers do not zoom on focus.
const mobileInputUi = { base: 'text-base sm:text-sm' };
function selectState(value: unknown) {
  webDetails.value.billingState = typeof value === 'string' ? value : null;
}
function selectCurrency(value: unknown) {
  const offered = webOffers.value?.currencies ?? [];
  if (offered.includes(value as WebCurrencyCode)) applyWebCurrency(value as WebCurrencyCode);
}
const cadence = ref<BillingCadence>('annual');
const selected = computed(() => offers.value.find((offer) => offer.cadence === cadence.value));
const annualFraming = computed(() => annualPlanFraming(
  offers.value.find((offer) => offer.cadence === 'annual'),
  offers.value.find((offer) => offer.cadence === 'monthly')
));
// Store-managed purchases (granted Pro has nothing to manage).
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]
  .filter((source): source is 'web' | 'apple' | 'google' => source !== 'promotional'));
const busy = computed(() => isPurchasing.value || isRestoring.value);
const purchaseEnabled = computed(() => status.value?.purchaseChannels[channel].enabled ?? false);
const [DefineContent, Content] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();
const analytics = useAnalytics();
const trigger = computed(() => props.trigger ?? (props.reason ? 'contextual' : 'acquisition'));
let viewed = false;
const usageLimits = computed(() => {
  const usage = status.value?.usage;
  // Limits are a trial concern: a paid plan's counts are unlimited (also when the store check is
  // unavailable and isPro is false), and they are never shown as numbers.
  if (!usage || isUnlimitedCount(usage.activeHabits.limit)) return [];

  const formatStorageLimit = (bytes: number) => {
    if (bytes >= 1_000_000_000) return `${Math.round(bytes / 1_000_000_000)} GB`;
    return `${Math.ceil(bytes / 1_000_000)} MB`;
  };
  // The unit is shown once when usage and limit share it ("120 / 250 MB"), on both otherwise ("546 MB / 2 GB").
  const formatStorageValue = (bytes: number) => {
    const value = formatStorageLimit(bytes);
    const limitUnit = formatStorageLimit(usage.storageBytes.limitBytes).split(' ')[1];
    return value.endsWith(` ${limitUnit}`) ? value.slice(0, -limitUnit!.length - 1) : value;
  };

  const habitsAtLimit = usage.activeHabits.used >= usage.activeHabits.limit;
  const guidedStoryDelta = props.context?.action === 'guided_story' ? props.context.requestedDelta : 0;
  const storyIfAdded = usage.storyItems.used + guidedStoryDelta;
  const storyAtLimit = storyIfAdded >= usage.storyItems.limit;
  const storageAtLimit = usage.storageBytes.totalChargedBytes >= usage.storageBytes.limitBytes;

  return [
    {
      label: 'Active habits',
      icon: appIcons.habits,
      used: `${usage.activeHabits.used} / ${usage.activeHabits.limit}`,
      isAtOrNear: habitsAtLimit || usage.activeHabits.isApproachingQuota || props.reason === 'active_habits',
    },
    {
      label: guidedStoryDelta ? 'Story items if added' : 'Story items',
      icon: appIcons.story,
      used: `${storyIfAdded} / ${usage.storyItems.limit}`,
      isAtOrNear: storyAtLimit || usage.storyItems.isApproachingQuota || props.reason === 'story_items',
    },
    {
      label: 'Media storage',
      icon: appIcons.media,
      used: `${formatStorageValue(usage.storageBytes.totalChargedBytes)} / ${formatStorageLimit(usage.storageBytes.limitBytes)}`,
      isAtOrNear: storageAtLimit || usage.storageBytes.isApproachingQuota || props.reason === 'storage_bytes',
    },
  ];
});
function dismiss() {
  analytics.capture('paywall_dismissed', { trigger: trigger.value,
    resource: props.reason ?? null, platform: channel });
  emit('update:open', false);
  emit('close');
}
function handleFooterDismiss() {
  if (trigger.value === 'contextual') {
    emit('update:open', false);
    emit('back');
    return;
  }
  dismiss();
}
watch(() => props.open, (open) => {
  if (!open) { viewed = false; return; }
  cadence.value = 'annual';
  if (channel === 'web' && !phoneTools.value) loadPhoneTools().then((tools) => { phoneTools.value = tools; }).catch(() => undefined);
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
      <!-- T0051: where the account stands (trial days left, or the archive after the trial) -->
      <div
        v-if="!isPro && (access.archived.value || access.trialLabel.value)"
        class="space-y-1 rounded-card border border-default/60 bg-elevated/70 p-3.5 text-center"
      >
        <p class="text-sm font-semibold text-highlighted">
          {{ access.archived.value ? 'Your free trial has ended' : access.trialLabel.value }}
        </p>
        <p class="text-xs text-muted">
          {{ access.archived.value
            ? 'Everything you saved is safe and stays viewable and exportable. Get Pro to add or change things.'
            : 'Buying now starts Pro today. Nothing is charged automatically when the trial ends.' }}
        </p>
      </div>
      <!-- Subsection: What Pro unlocks (leads; T0049) -->
      <div class="space-y-2">
        <div class="flex items-center justify-center gap-1.5 text-sm font-semibold text-highlighted">
          <UIcon name="i-lucide-crown" class="size-4 text-primary" aria-hidden="true" />
          <span>Pro keeps your whole story</span>
        </div>
        <div class="space-y-2 rounded-card border border-default/60 bg-elevated/70 p-3.5 text-sm text-default">
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-4 shrink-0 text-primary" />
            <span class="min-w-0 break-words">Every memory and phase of your story, with no limit</span>
          </div>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-4 shrink-0 text-primary" />
            <span class="min-w-0 break-words">Unlimited active habits</span>
          </div>
          <div class="flex items-center gap-2">
            <UIcon name="i-lucide-check-circle-2" class="size-4 shrink-0 text-primary" />
            <span class="min-w-0 break-words">{{ formatBytes(PLAN_LIMITS.pro.maxStorageBytes) }} cloud storage for photos, videos and previews</span>
          </div>
        </div>
      </div>

      <!-- Subsection: Subscription Plans -->
      <div v-if="isCatalogLoading || (!status && isLoading)" class="space-y-3" role="status" aria-label="Loading subscription prices">
        <USkeleton class="app-skeleton app-skeleton-card h-20 w-full rounded-card" /><USkeleton class="app-skeleton app-skeleton-card h-20 w-full rounded-card" />
      </div>
      <p v-else-if="!status" class="text-sm text-muted">Your plan details could not be loaded. Check your connection and try again.</p>
      <fieldset v-else-if="canBuy && offers.length && !pendingPurchase" class="space-y-2.5" :disabled="busy">
        <legend class="sr-only">Choose a subscription</legend>
        <label
          v-for="offer in offers" :key="offer.cadence"
          class="flex min-h-14 cursor-pointer items-start gap-3 rounded-card border border-default p-3.5 transition-colors"
          :class="cadence === offer.cadence ? 'border-primary/50 bg-elevated shadow-xs' : 'bg-default/50 hover:bg-default'">
          <input v-model="cadence" type="radio" name="billing-cadence" :value="offer.cadence" class="mt-1 size-4 shrink-0 cursor-pointer accent-[var(--ui-primary)]">
          <span class="min-w-0 flex-1 space-y-0.5">
            <span class="flex items-center justify-between">
              <span class="font-semibold text-highlighted text-sm">{{ offer.cadence === 'annual' ? 'Annual plan' : 'Monthly plan' }}</span>
              <UBadge v-if="offer.cadence === 'annual'" color="primary" variant="subtle" size="xs">Best value</UBadge>
            </span>
            <span class="block text-base font-bold text-highlighted font-display break-words">{{ offer.price }} / {{ offer.cadence === 'annual' ? 'year' : 'month' }}</span>
            <span v-if="offer.cadence === 'annual' && annualFraming" class="block text-xs text-muted">
              {{ annualFraming.monthlyEquivalent }} / month<template v-if="annualFraming.savingPercent"> · save {{ annualFraming.savingPercent }}% vs monthly</template>
            </span>
            <span v-if="offer.trial" class="block text-xs text-muted">{{ offer.trial }} free, then {{ offer.price }} per {{ offer.cadence === 'annual' ? 'year' : 'month' }}.</span>
          </span>
        </label>
      </fieldset>

      <div v-if="showWebForm" class="space-y-3">
        <UFormField v-if="currencyItems.length > 1" label="Pay in">
          <USelect
            :model-value="webCurrency ?? undefined"
            :items="currencyItems"
            value-key="value"
            label-key="label"
            class="w-full"
            :ui="mobileInputUi"
            :disabled="busy"
            @update:model-value="selectCurrency"
          />
        </UFormField>
        <UFormField v-if="needsState" label="State" help="Used for GST on your invoice.">
          <USelect
            :model-value="webDetails.billingState ?? undefined"
            :items="stateItems"
            value-key="value"
            label-key="label"
            placeholder="Select your State"
            class="w-full"
            :ui="mobileInputUi"
            :disabled="busy"
            @update:model-value="selectState"
          />
        </UFormField>
        <UFormField v-if="needsPhone" label="Mobile number" :help="phoneError ? undefined : phoneHelp" :error="phoneError">
          <PhoneNumberField
            ref="phoneField"
            v-model="webDetails.phone"
            v-model:country="phoneCountry"
            :tools="phoneTools"
            :country-locked="webCurrency === 'INR'"
            :placeholder="phonePlaceholder"
            :input-ui="mobileInputUi"
            :disabled="busy"
          />
        </UFormField>
      </div>

      <!-- Subsection: trial usage (supporting detail, below the plans; meaningless in the archive) -->
      <div v-if="usageLimits.length && !access.archived.value" class="space-y-2">
        <div class="flex items-center justify-center text-xs font-medium text-muted">
          <span class="flex items-center gap-1.5">
            <UIcon name="i-lucide-gauge" class="size-4 text-muted" />
            <span>{{ access.inTrial.value ? 'Your trial usage' : 'Your usage' }}</span>
          </span>
        </div>
        <div class="grid grid-cols-2 gap-2 rounded-card border border-default/60 bg-elevated/70 p-3.5">
          <div
            v-for="item in usageLimits"
            :key="item.label"
            class="rounded-md border px-2.5 py-2 text-sm flex"
            :class="[
              useMobileShell
                ? 'flex-col items-center justify-center gap-1.5 p-3 text-center'
                : 'sm:flex-row sm:items-center sm:justify-between sm:gap-x-1 sm:gap-y-1',
              item.isAtOrNear ? 'border-warning/40 bg-warning/10' : 'border-default/60 bg-default/50'
            ]"
          >
            <!-- Mobile: centered compact card -->
            <template v-if="useMobileShell">
              <div class="flex items-center justify-center gap-1.5 min-w-0 max-w-full">
                <UIcon :name="item.icon" class="size-4 shrink-0" :class="item.isAtOrNear ? 'text-warning' : 'text-muted'" />
                <span class="truncate text-xs font-medium" :class="item.isAtOrNear ? 'text-highlighted' : 'text-muted'">{{ item.label }}</span>
              </div>
              <div
                class="font-display text-xs font-bold tabular-nums"
                :class="item.isAtOrNear ? 'text-warning' : 'text-muted'"
              >
                {{ item.used }}
              </div>
            </template>
            <!-- Web / Desktop: row layout -->
            <template v-else>
              <div class="flex min-w-0 flex-1 items-center gap-1.5 break-words">
                <UIcon :name="item.icon" class="size-4 shrink-0" :class="item.isAtOrNear ? 'text-warning' : 'text-muted'" />
                <span :class="item.isAtOrNear ? 'text-highlighted font-medium' : 'text-muted'">{{ item.label }}</span>
              </div>
              <span
                class="max-w-full shrink-0 font-display text-xs font-semibold tabular-nums"
                :class="item.isAtOrNear ? 'text-warning font-bold' : 'text-muted'"
              >
                {{ item.used }}
              </span>
            </template>
          </div>
        </div>
      </div>

      <!-- Subsection: Details & Disclosures -->
      <div class="space-y-2">
        <p v-if="selected && canBuy" class="text-caption text-muted">
          {{ selected.trial ? 'Payment method required for trial. ' : '' }}Renews at {{ selected.price }} / {{ cadence === 'annual' ? 'year' : 'month' }} unless cancelled.{{ channel === 'web' && webCurrency && webTaxNote(webCurrency) ? ` ${webTaxNote(webCurrency)}` : '' }}
        </p>
        <p v-if="error" role="status" class="text-xs text-error">{{ error }}</p>

        <!-- Terms and Privacy moved to the right -->
        <p v-if="selected && canBuy && channel === 'web'" class="text-caption text-muted">
          Your first web purchase has a 14-day money-back guarantee.
          <NuxtLink v-bind="legalLink('/terms#refunds', { newTab: true })" class="underline underline-offset-2 hover:text-default transition-colors">Refund terms</NuxtLink>
        </p>
        <div class="flex flex-wrap justify-end gap-3.5 border-t border-default/40 pt-2 text-xs text-muted">
          <NuxtLink v-bind="legalLink('/terms', { newTab: true })" class="underline underline-offset-2 hover:text-default transition-colors">Terms of Service</NuxtLink>
          <NuxtLink v-bind="legalLink('/privacy', { newTab: true })" class="underline underline-offset-2 hover:text-default transition-colors">Privacy Policy</NuxtLink>
        </div>
      </div>
    </div>
  </DefineContent>
  <DefineActions>
    <div class="w-full space-y-3">
      <UButton
        v-if="canBuy && !pendingPurchase && purchaseEnabled" block size="lg" variant="solid" :loading="isPurchasing"
        :disabled="!canPurchase || !selected || !webFormValid" @click="subscribe">
        {{ selected?.trial ? 'Start free trial' : 'Subscribe' }}
      </UButton>
      <div v-if="sources.length || pendingPurchase || status?.accessStatus === 'verification_unavailable' || !status || (purchaseEnabled && !offers.length && !isPro && !isCatalogLoading)" class="flex flex-wrap items-center gap-2">
        <UButton v-for="source in sources.filter(item => !(channel === 'web' && item === 'web'))" :key="source" color="neutral" variant="outline" @click="manageSubscription(source)">
          {{ source === 'apple' ? 'Manage Apple' : source === 'google' ? 'Manage Google Play' : 'Purchased on the website' }}
        </UButton>
        <UButton
          v-if="pendingPurchase || status?.accessStatus === 'verification_unavailable'" variant="outline"
          :loading="isLoading" @click="complete(() => fetchStatus(true))">Refresh purchases</UButton>
        <UButton v-if="!status" variant="outline" :loading="isLoading" @click="() => { void fetchStatus(); }">Try again</UButton>
        <UButton v-if="purchaseEnabled && !offers.length && !isPro && !isCatalogLoading" color="neutral" variant="outline" @click="() => { void loadOffers(); }">Retry loading prices</UButton>
      </div>
      <div class="flex flex-wrap items-center justify-between gap-2">
        <UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" @click="handleFooterDismiss">
          {{ trigger === 'contextual' ? 'Back to options' : access.inTrial.value ? 'Continue with your trial' : trigger === 'acquisition' ? 'Not now' : 'Close' }}
        </UButton>
        <UButton
          v-if="purchaseEnabled || pendingPurchase || sources.length"
          color="neutral" variant="ghost" :loading="isRestoring" :disabled="busy"
          @click="complete(restorePurchases)">{{ channel === 'web' ? 'Refresh purchases' : 'Restore purchases' }}</UButton>
      </div>
    </div>
  </DefineActions>
  <MobileFullscreenSurface
    v-if="useMobileShell" :open="open" title="All My Days Pro" layer="billing"
    content-class="p-4" @update:open="(value) => { if (!value) dismiss(); }" @after:leave="emit('after:leave')">
    <template #done>
      <UButton
        color="error"
        variant="soft"
        square
        icon="i-lucide-x"
        class="mobile-icon-button mobile-icon-button--close"
        aria-label="Close"
        @click="dismiss"
      />
    </template>
    <Content /><template #footer><Actions /></template>
  </MobileFullscreenSurface>
  <UModal
    v-else :open="open" title="All My Days Pro" :ui="{ overlay: 'z-[130]', content: 'z-[131] max-w-xl' }"
    @update:open="(value) => { if (!value) dismiss(); }" @after:leave="emit('after:leave')">
    <template #header>
      <div class="relative flex w-full items-center justify-center gap-2 px-10 text-highlighted">
        <UIcon name="i-lucide-crown" class="size-4 text-primary" aria-hidden="true" />
        <span class="font-display text-base font-semibold">All My Days Pro</span>
        <UButton color="error" variant="ghost" square icon="i-lucide-x" class="web-close-x absolute right-0" aria-label="Close Pro details" @click="dismiss" />
      </div>
    </template>
    <template #body><Content /></template><template #footer><Actions /></template>
  </UModal>
</template>
