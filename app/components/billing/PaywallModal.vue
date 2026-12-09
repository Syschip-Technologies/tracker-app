<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core';
import { appIcons } from '~/utils/appIcons';
import { useBilling } from '~~/app/composables/useBilling';
import { annualPlanFraming, formatBytes, PLAN_LIMITS, type BillingCadence } from '~~/lib/domain/billing';
import type { LimitContext } from '~/composables/useBillingPaywall';
import { loadPhoneTools, type PhoneTools } from '~/utils/phoneInput';
import PhoneNumberField from '~/components/billing/PhoneNumberField.vue';
import { formatWebMoney, INDIAN_STATES, razorpayContact, WEB_CURRENCY_LABELS, WEB_REGULAR_PRICES, webTaxNote, type WebCurrencyCode } from '~~/lib/domain/webBilling';

const props = defineProps<{
  open: boolean; reason?: string | null; context?: LimitContext | null; trigger?: 'contextual' | 'acquisition' | 'settings';
  /** A limit sheet opened this one and Back returns to it (not for offers that open Pro directly). */
  canGoBack?: boolean;
}>();
const emit = defineEmits<{ 'update:open': [value: boolean]; close: []; back: []; success: []; 'after:leave': [] }>();
const { useMobileShell } = useMobileShellRuntime();
const legalLink = useLegalLink();
const { status, isPro, offers, isLoading, isCatalogLoading, isPurchasing, isRestoring, pendingPurchase,
  canPurchase, channel, error, loadOffers, purchase, restorePurchases, fetchStatus, recheckStatus, manageSubscription,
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
const showSubscribe = computed(() => canBuy.value && !pendingPurchase.value && purchaseEnabled.value);
const [DefineContent, Content] = createReusableTemplate();
const [DefineActions, Actions] = createReusableTemplate();
const analytics = useAnalytics();
const trigger = computed(() => props.trigger ?? (props.reason ? 'contextual' : 'acquisition'));
let viewed = false;
// What Pro gives, strongest first; claims match the public pricing page (pages/pricing.vue).
const benefits = [
  { icon: appIcons.story, title: 'Your whole story, unlimited', detail: 'Memories, journal entries and habits, with no caps' },
  { icon: appIcons.media, title: `${formatBytes(PLAN_LIMITS.pro.maxStorageBytes)} for photos and video`, detail: 'Originals kept, on every memory and entry' },
  { icon: 'i-lucide-monitor-smartphone', title: 'Web, iPhone and Android', detail: 'One subscription, in sync everywhere' },
  { icon: 'i-lucide-shield-check', title: 'Private and yours', detail: 'No ads, never sold, not used to train AI' }
];
/** Web launch prices show the regular price struck through, as on the pricing page; store prices have none. */
function regularPrice(offer: { cadence: BillingCadence; currency: string; amount: number }) {
  if (channel !== 'web' || !(offer.currency in WEB_REGULAR_PRICES)) return null;
  const regular = WEB_REGULAR_PRICES[offer.currency as WebCurrencyCode][offer.cadence];
  return regular > Math.round(offer.amount * 100) ? formatWebMoney(regular, offer.currency) : null;
}
// Beside the purchase button, so price, period and what follows a store trial are visible with it on any screen.
const purchaseTerms = computed(() => {
  const offer = selected.value;
  if (!offer) return null;
  const period = offer.cadence === 'annual' ? 'year' : 'month';
  const cancel = channel === 'web' ? 'Cancel anytime; 14-day money-back on your first purchase.'
    : `Cancel anytime in ${channel === 'apple' ? 'the App Store' : 'Google Play'}.`;
  // T0051: buying during the account's free trial charges today and ends that trial (owner, 2026-12-01).
  const trialEnds = access.inTrial.value && !offer.trial ? 'Charged today; this ends your free trial. ' : '';
  return `${trialEnds}${offer.trial ? `${offer.trial} free, then ` : ''}${offer.price} / ${period}, renews until cancelled. ${cancel}`;
});
function dismiss() {
  analytics.capture('paywall_dismissed', { trigger: trigger.value,
    resource: props.reason ?? null, platform: channel });
  emit('update:open', false);
  emit('close');
}
// Back returns to the limit sheet that opened this one; every other entry closes with the X only.
function back() {
  emit('update:open', false);
  emit('back');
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

// Restore and Refresh purchases answer once, so their failure is a short-lived notice in the sheet's own live
// region (a modal hides app-level toasts from screen readers), never a lasting line by the purchase button. The
// sheet closes only on this check's own verified Pro result; a check that ends after the account changed is ignored.
const user = useSupabaseUser();
const accountId = () => { const value = user.value as { id?: string; sub?: string } | null; return value?.id ?? value?.sub ?? null; };
const checkNotice = ref<string | null>(null);
let noticeTimer: ReturnType<typeof setTimeout> | undefined;
onBeforeUnmount(() => clearTimeout(noticeTimer));
watch(() => props.open, () => { clearTimeout(noticeTimer); checkNotice.value = null; });
/** `unconfirmed`: the notice when the check answered but found no Pro (Refresh purchases); without it that stays
 * silent (Restore: a store dialog the user cancelled). */
async function checkPurchases(action: () => Promise<{ isPro: boolean } | null | undefined>, unconfirmed?: string) {
  const owner = accountId();
  let result: { isPro: boolean } | null | undefined = null;
  try { result = await action(); } catch { /* the shared error carries the message */ }
  if (accountId() !== owner) return;
  if (result?.isPro) { succeed(); return; }
  const notice = error.value ?? (result && unconfirmed ? unconfirmed : null);
  if (!notice) return;
  checkNotice.value = notice;
  error.value = null;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => { checkNotice.value = null; }, 8000);
}
function succeed() {
  if (props.reason) analytics.capture('quota_upgrade_converted', { resource: props.reason, platform: channel });
  emit('success');
  emit('update:open', false);
}
async function complete(action: () => Promise<unknown>) {
  try {
    await action();
    if (isPro.value) succeed();
  } catch { /* The shared account-scoped model owns actionable feedback. */ }
}
</script>

<template>
  <!--
    Invariants: one screen built to convert, in this order: brand headline (the ended-trial line only in the
    archive; no trial countdown), four benefits with a one-line detail each, plans, web billing details, then
    one line of fine print. The footer is one row (Back, only when opened from the limit sheet, beside the
    purchase button), the cancel-anytime line, and recovery actions in rare states; X is the only dismiss. No boxed sections other than the plan choices
    and no usage numbers (Plan & usage and the limit sheet own those). Prices are prefetched (app.vue), so a
    skeleton shows only while no plans are known. The selected price, period and what follows a store trial sit
    beside the purchase button; Restore, Terms and Privacy stay visible before purchase (store rules).
  -->
  <DefineContent>
    <div class="space-y-6">
      <div class="flex flex-col items-center gap-2 text-center">
        <Logo class="h-11" />
        <h2 class="font-display text-xl font-semibold text-highlighted">Keep your whole story</h2>
        <p class="max-w-sm text-sm text-muted">
          {{ access.archived.value && !isPro
            ? `${access.archiveTitle.value}. Everything you saved is safe; Pro lets you add to it again.`
            : 'Your memories, days and habits, kept together in one private place.' }}
        </p>
      </div>

      <ul class="mx-auto w-fit max-w-full space-y-3">
        <li v-for="benefit in benefits" :key="benefit.title" class="flex items-center gap-3">
          <span class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <UIcon :name="benefit.icon" class="size-4.5" aria-hidden="true" />
          </span>
          <span class="min-w-0">
            <span class="block text-sm font-semibold text-highlighted">{{ benefit.title }}</span>
            <span class="block text-xs text-muted">{{ benefit.detail }}</span>
          </span>
        </li>
      </ul>

      <div v-if="(isCatalogLoading && !offers.length) || (!status && isLoading)" class="space-y-2" role="status" aria-label="Loading subscription prices">
        <USkeleton class="app-skeleton app-skeleton-card h-16 w-full rounded-card" /><USkeleton class="app-skeleton app-skeleton-card h-16 w-full rounded-card" />
      </div>
      <p v-else-if="!status" class="text-center text-sm text-muted">Your plan details could not be loaded. Check your connection and try again.</p>
      <fieldset v-else-if="canBuy && offers.length && !pendingPurchase" class="space-y-2" :disabled="busy">
        <legend class="sr-only">Choose a subscription</legend>
        <label
          v-for="offer in offers" :key="offer.cadence"
          class="flex min-h-14 cursor-pointer items-center gap-3 rounded-card border p-3.5 transition-colors"
          :class="cadence === offer.cadence ? 'border-primary bg-elevated' : 'border-default bg-default/50 hover:bg-default'">
          <input v-model="cadence" type="radio" name="billing-cadence" :value="offer.cadence" class="size-4 shrink-0 cursor-pointer accent-[var(--ui-primary)]">
          <span class="min-w-0 flex-1">
            <span class="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span class="text-sm font-semibold text-highlighted">{{ offer.cadence === 'annual' ? 'Annual' : 'Monthly' }}</span>
              <UBadge v-if="offer.cadence === 'annual' && annualFraming?.savingPercent" color="primary" variant="subtle" size="xs">Save {{ annualFraming.savingPercent }}% on monthly</UBadge>
            </span>
            <span v-if="offer.cadence === 'annual' && annualFraming" class="block text-xs text-muted">{{ annualFraming.monthlyEquivalent }} / month</span>
            <span v-if="offer.trial" class="block text-xs text-muted">{{ offer.trial }} free</span>
          </span>
          <span class="shrink-0 text-right">
            <s v-if="regularPrice(offer)" class="block text-xs text-muted">{{ regularPrice(offer) }}</s>
            <span class="block font-display text-base font-bold text-highlighted">{{ offer.price }}</span>
            <span class="block text-xs text-muted">{{ offer.cadence === 'annual' ? 'per year' : 'per month' }}</span>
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

      <div class="space-y-1.5 text-center text-caption text-muted">
        <p v-if="selected && canBuy && (selected.trial || (channel === 'web' && webCurrency && webTaxNote(webCurrency)))">
          {{ selected.trial ? 'Payment method required for the free trial. ' : '' }}{{ channel === 'web' && webCurrency ? webTaxNote(webCurrency) : '' }}
        </p>
        <p class="flex flex-wrap gap-x-3 gap-y-1" :class="useMobileShell ? 'justify-end' : 'justify-center'">
          <button
            v-if="purchaseEnabled || pendingPurchase || sources.length" type="button"
            class="relative underline underline-offset-2 transition-colors after:absolute after:-inset-x-2 after:-inset-y-4 after:content-[''] hover:text-default disabled:cursor-default disabled:opacity-60"
            :disabled="busy || isCatalogLoading" :aria-busy="isRestoring" @click="checkPurchases(restorePurchases)">
            {{ isRestoring ? 'Checking purchases…' : channel === 'web' ? 'Refresh purchases' : 'Restore purchases' }}
          </button>
          <NuxtLink v-bind="legalLink('/terms', { newTab: true })" class="underline underline-offset-2 transition-colors hover:text-default">Terms</NuxtLink>
          <NuxtLink v-bind="legalLink('/privacy', { newTab: true })" class="underline underline-offset-2 transition-colors hover:text-default">Privacy</NuxtLink>
        </p>
      </div>
    </div>
  </DefineContent>
  <DefineActions>
    <div class="w-full space-y-2">
      <p v-if="error" role="status" class="text-center text-xs text-error">{{ error }}</p>
      <p role="status" aria-live="polite" class="text-center text-xs text-error empty:hidden">{{ checkNotice ?? '' }}</p>
      <div v-if="showSubscribe || canGoBack" class="flex items-center gap-2">
        <UButton
          v-if="canGoBack" color="neutral" variant="outline" size="lg" icon="i-lucide-arrow-left"
          class="shrink-0" :class="useMobileShell ? 'min-h-11 rounded-full' : undefined" @click="back">Back</UButton>
        <UButton
          v-if="showSubscribe" block size="lg" variant="solid" :loading="isPurchasing"
          class="min-w-0 flex-1" :class="useMobileShell ? 'min-h-11 rounded-full' : undefined"
          :disabled="!canPurchase || !selected || !webFormValid" @click="subscribe">
          {{ selected?.trial ? 'Start free trial' : 'Subscribe' }}
        </UButton>
      </div>
      <p v-if="showSubscribe && purchaseTerms" class="text-center text-xs text-muted">{{ purchaseTerms }}</p>
      <div v-if="sources.length || pendingPurchase || status?.accessStatus === 'verification_unavailable' || !status || (purchaseEnabled && !offers.length && !isPro && !isCatalogLoading)" class="flex flex-wrap items-center justify-center gap-2">
        <UButton v-for="source in sources.filter(item => !(channel === 'web' && item === 'web'))" :key="source" color="neutral" variant="outline" @click="manageSubscription(source)">
          {{ source === 'apple' ? 'Manage Apple' : source === 'google' ? 'Manage Google Play' : 'Purchased on the website' }}
        </UButton>
        <UButton
          v-if="pendingPurchase || status?.accessStatus === 'verification_unavailable'" variant="outline"
          :loading="isLoading" @click="checkPurchases(() => recheckStatus(), 'Your purchase isn’t confirmed yet. Check again in a moment.')">Refresh purchases</UButton>
        <UButton v-if="!status" variant="outline" :loading="isLoading" @click="() => { void recheckStatus(false).then(() => { if (purchaseEnabled && !offers.length) void loadOffers(); }).catch(() => undefined); }">Try again</UButton>
        <UButton v-if="purchaseEnabled && !offers.length && !isPro && !isCatalogLoading" color="neutral" variant="outline" @click="() => { void loadOffers(); }">Retry loading prices</UButton>
      </div>
    </div>
  </DefineActions>
  <MobileFullscreenSurface
    v-if="useMobileShell" :open="open" title="All My Days Pro" layer="billing"
    content-class="p-4" @update:open="(value) => { if (!value) dismiss(); }" @after:leave="emit('after:leave')">
    <template #done>
      <CloseButton platform="mobile" label="Close" @click="dismiss" />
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
        <CloseButton platform="web" class="absolute right-0" label="Close Pro details" @click="dismiss" />
      </div>
    </template>
    <template #body><Content /></template><template #footer><Actions /></template>
  </UModal>
</template>
