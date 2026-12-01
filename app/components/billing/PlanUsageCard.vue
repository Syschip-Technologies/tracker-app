<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import { createReusableTemplate } from '@vueuse/core';
import { isUnlimitedCount } from '~~/lib/domain/billing';
import { formatWebMoney } from '~~/lib/domain/webBilling';
import { useBilling } from '~~/app/composables/useBilling';

const props = defineProps<{ mobile?: boolean }>();
const platform = computed(() => props.mobile ? 'mobile' as const : 'web' as const);
const [DefineGroup, Group] = createReusableTemplate<{ label: string }>();

const { status, isLoading, isPro, usage, error, pendingPurchase, statusReadFailed, fetchStatus, recheckStatus, manageSubscription, channel,
  webSubscription, webReturnPending: returningFromCheckout, webHistory, loadWebSubscription, loadWebHistory, cancelWebSubscription } = useBilling();
const showWebSubscription = computed(() => channel === 'web' && (returningFromCheckout.value
  || (webSubscription.value !== null && !['expired', 'abandoned'].includes(webSubscription.value.state))));
const historyLabel = (item: { kind: string; status: string }) => item.status === 'failed' ? 'Payment failed'
  : item.kind === 'refund' ? 'Refund' : item.kind === 'chargeback' ? 'Chargeback' : 'Payment';
const formatAmount = formatWebMoney;
const confirmingCancel = ref(false);
const cancelling = ref(false);
const webPaidThrough = computed(() => webSubscription.value?.paidThroughAt
  ? new Date(webSubscription.value.paidThroughAt).toLocaleDateString() : null);
async function stopRenewal() {
  cancelling.value = true;
  try { await cancelWebSubscription(); if (!error.value) confirmingCancel.value = false; } finally { cancelling.value = false; }
}
// Web subscriptions are managed inline below; other sources open their store's settings. Granted
// (promotional) Pro has nothing to manage.
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]
  .filter((source): source is 'web' | 'apple' | 'google' => source !== 'promotional' && !(channel === 'web' && source === 'web')));
// Renewal copy comes from the paid subscription itself (latest-ending active one), never from a
// complimentary grant that may end later; the grant's own end date is shown separately.
const latest = <T extends { currentPeriodEndsAt: string | null }>(items: T[]) =>
  [...items].sort((a, b) => String(b.currentPeriodEndsAt).localeCompare(String(a.currentPeriodEndsAt)))[0] ?? null;
const paidAccess = computed(() => latest((status.value?.subscriptions ?? []).filter(item => item.isActive && item.source !== 'promotional')));
const grantAccess = computed(() => latest((status.value?.subscriptions ?? []).filter(item => item.isActive && item.source === 'promotional')));
const billingPaywall = useBillingPaywall();
const access = useAccessState();
const planDetail = computed(() => {
  const billing = status.value;
  if (!billing) return;

  if (isPro.value) {
    const paid = paidAccess.value;
    const grant = grantAccess.value;
    const source = paid?.source ?? (grant ? null : billing.source);
    const state = paid ? paid.state : billing.subscriptionState;
    const periodEnd = paid ? paid.currentPeriodEndsAt : billing.currentPeriodEndsAt;
    const cancels = paid ? paid.cancelAtPeriodEnd : billing.cancelAtPeriodEnd;
    const details: string[] = [];
    if (source) {
      details.push(`Subscribed via ${source}`);
      if (state === 'trial' && billing.trialEndsAt) {
        details.push(`Trial ends ${new Date(billing.trialEndsAt).toLocaleDateString()}`);
      } else if (periodEnd) {
        details.push(`${cancels ? 'Access until' : 'Renews'} ${new Date(periodEnd).toLocaleDateString()}`);
      }
    }
    if (grant) {
      details.push(grant.currentPeriodEndsAt
        ? `Complimentary Pro until ${new Date(grant.currentPeriodEndsAt).toLocaleDateString()}`
        : 'Complimentary Pro');
    }
    if (details.length) return details.join(' · ');
  }

  if (access.inTrial.value && access.trialEndsAt.value) {
    const end = new Date(access.trialEndsAt.value).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
    return `Ends ${end}. No automatic charge.`;
  }
  if (access.archived.value) {
    // A purchase uses up the trial: a former subscriber's archive says when Pro ended. A refund ends access at once,
    // so it shows no date (the stored period end is the scheduled one); a date is only shown once it has passed.
    const last = latest((billing.subscriptions ?? []).filter(item => item.source !== 'promotional'));
    const tail = 'View and export your data; get Pro to add or edit.';
    if (last?.state === 'refunded') return `Refunded. ${tail}`;
    const ended = last?.currentPeriodEndsAt && Date.parse(last.currentPeriodEndsAt) <= Date.now() ? last.currentPeriodEndsAt : null;
    return ended ? `Ended ${new Date(ended).toLocaleDateString()}. ${tail}` : 'View and export your data. Get Pro to add or edit.';
  }
  if (billing.accessStatus === 'verification_unavailable') return 'Couldn’t verify purchases. Check again in a moment.';
});
const manageLabels = { apple: 'Manage Apple', google: 'Manage Google Play', web: 'Purchased on the website' };

function formatStorageGb(bytes: number): string {
  if (bytes <= 0) return '0';
  const gigabytes = bytes / 1_000_000_000;
  if (gigabytes < 0.01) return '<0.01';
  return Number.parseFloat(gigabytes.toFixed(gigabytes < 1 ? 2 : 1)).toString();
}

// Plan reads fresh status on open and every five minutes while it stays visible (usage is recomputed per read;
// the server re-syncs a purchase snapshot older than five minutes, and webhooks, store returns and the native SDK
// listener update it sooner), so there is no routine refresh button. A manual re-check shows only when it can
// help: a status read failed, the store check is unavailable, or a purchase is pending.
const needsRecheck = computed(() => Boolean(error.value) || statusReadFailed.value || !status.value
  || status.value?.accessStatus === 'verification_unavailable' || status.value?.accessStatus === 'purchase_pending'
  || (pendingPurchase.value && !isPro.value));
let revalidateTimer: ReturnType<typeof setInterval> | undefined;
onBeforeUnmount(() => clearInterval(revalidateTimer));
onMounted(() => {
  revalidateTimer = setInterval(() => {
    if (document.visibilityState === 'visible' && !returningFromCheckout.value) fetchStatus().catch(() => {});
  }, 300_000);
  if (!returningFromCheckout.value) fetchStatus().catch(() => {});
  if (channel === 'web') {
    void loadWebSubscription().catch(() => undefined);
    void loadWebHistory().catch(() => undefined);
  }
});

function openPaywall() { billingPaywall.showPlanDetails(); }

// One line per web-subscription state; warnings need the subscriber to act.
const webSubscriptionStatus = computed(() => {
  const subscription = webSubscription.value;
  if (returningFromCheckout.value) return { text: 'Confirming your payment… Do not pay again.', warning: false };
  if (!subscription) return null;
  const graceEnds = subscription.graceEndsAt ? new Date(subscription.graceEndsAt).toLocaleDateString() : '';
  if (subscription.state === 'checkout') return { text: 'Payment is processing. This can take a few minutes; do not pay again.', warning: false };
  if (subscription.state === 'grace' && subscription.paymentIssue === 'none') return { text: 'Your renewal is processing. Pro continues in the meantime.', warning: false };
  if (subscription.state === 'grace' && subscription.paymentIssue === 'halted') return { text: `Renewal failed after several attempts. Use a different card to keep Pro after ${graceEnds}.`, warning: true };
  if (subscription.state === 'grace') return { text: `Your last renewal failed. It's retried automatically, and you can update your card from the payment email; Pro continues until ${graceEnds}.`, warning: true };
  if (subscription.state === 'on_hold') return { text: 'Renewal failed. Subscribe again with a different card to restore Pro.', warning: true };
  if (subscription.autoRenew) return { text: `Renews ${webPaidThrough.value} (${subscription.cadence === 'annual' ? 'yearly' : 'monthly'}).`, warning: false };
  return { text: `Renewal stopped. Pro continues until ${webPaidThrough.value}.`, warning: false };
});

// Usage tiles, one per quota: "used / limit" with a bar where there is a limit. The archive's quotas are 0: its
// retained counts show without a bar (no "/ 0", no NaN or full bar). Journal entries are always unlimited.
const usageRows = computed(() => {
  const value = usage.value;
  if (!value) return [];
  const count = (label: string, item: { used: number; limit: number }) => isUnlimitedCount(item.limit)
    ? { label, value: `${item.used} · Unlimited`, percent: null, full: false, color: 'primary' as const }
    : item.limit > 0
      ? { label, value: `${item.used} / ${item.limit}`, percent: Math.min(100, Math.round(item.used / item.limit * 100)),
          full: item.used >= item.limit, color: item.used >= item.limit ? 'warning' as const : 'primary' as const }
      : { label, value: `${item.used}`, percent: null, full: false, color: 'primary' as const };
  const storage = value.storageBytes;
  const storageFull = storage.limitBytes > 0 && storage.totalChargedBytes >= storage.limitBytes;
  return [
    count('Active habits', value.activeHabits),
    count('Story items', value.storyItems),
    {
      label: 'Media storage',
      value: storage.limitBytes > 0
        ? `${formatStorageGb(storage.totalChargedBytes)} / ${formatStorageGb(storage.limitBytes)} GB`
        : `${formatStorageGb(storage.totalChargedBytes)} GB`,
      percent: storage.limitBytes > 0 ? Math.min(100, Math.round(storage.totalChargedBytes / storage.limitBytes * 100)) : null,
      full: storageFull, color: storageFull ? 'warning' as const : 'primary' as const
    },
    { label: 'Journal entries', value: 'Unlimited', percent: 100, full: false, color: 'success' as const }
  ];
});

</script>

<template>
  <div>
    <!-- Current Plan Row -->
    <MobileRowGroup v-if="mobile" label="Plan">
      <MobileSettingsControlRow :title="access.planLabel.value" :detail="planDetail" :icon="isPro ? 'i-lucide-crown' : undefined">
        <div class="flex items-center gap-3">
          <UButton
            v-if="access.canBuy.value"
            size="sm"
            color="primary"
            variant="solid"
            icon="i-lucide-crown"
            label="Get Pro"
            class="relative min-h-8 rounded-full px-3 before:absolute before:inset-x-0 before:-inset-y-1.5"
            :ui="{ leadingIcon: 'size-4' }"
            @click="openPaywall"
          />
          <UButton
            v-if="needsRecheck"
            color="neutral"
            variant="ghost"
            square
            icon="i-lucide-refresh-cw"
            aria-label="Check purchases again"
            class="mobile-icon-button mobile-icon-button--plain shrink-0"
            :loading="isLoading"
            @click="recheckStatus().catch(() => undefined)"
          />
        </div>
      </MobileSettingsControlRow>
      <MobileListRow
        v-for="source in sources"
        :key="source"
        :title="manageLabels[source]"
        icon="i-lucide-external-link"
        icon-style="plain"
        :trailing-icon="false"
        class="!min-h-11 !py-1 [&_.mobile-row-title]:!text-sm"
        @click="manageSubscription(source)"
      />
    </MobileRowGroup>
    <div v-else class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="text-sm font-medium text-highlighted">Plan</label>
      <div class="flex items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <UBadge
              :color="isPro ? 'primary' : 'neutral'"
              :variant="isPro ? 'solid' : 'subtle'"
              size="sm"
              class="text-caption font-bold uppercase tracking-eyebrow"
            >
              {{ access.planLabel.value }}
            </UBadge>
          </div>
          <p v-if="planDetail" class="text-xs text-muted">{{ planDetail }}</p>
        </div>

        <div class="flex items-center justify-end gap-2 shrink-0">
          <AppButton
            v-if="access.canBuy.value"
            size="sm"
            @click="openPaywall()"
          >
            <UIcon name="i-lucide-crown" class="size-4" />
            <span>Get Pro</span>
          </AppButton>
          <AppButton
            v-for="source in sources"
            :key="source"
            tone="secondary"
            size="sm"
            @click="manageSubscription(source)"
          >
            {{ manageLabels[source] }}
          </AppButton>
          <UButton
            v-if="needsRecheck"
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-refresh-cw"
            aria-label="Check purchases again"
            :loading="isLoading"
            @click="recheckStatus().catch(() => undefined)"
          />
        </div>
      </div>
    </div>

    <DefineGroup v-slot="{ label, $slots }">
      <MobileRowGroup v-if="mobile" :label="label" class="mt-5"><component :is="$slots.default" /></MobileRowGroup>
      <component :is="$slots.default" v-else />
    </DefineGroup>

    <!-- Web subscription (Razorpay; Cashfree when selected) -->
    <Group v-if="showWebSubscription && webSubscriptionStatus" label="Subscription">
      <SettingsRow
        label="Subscription" title="Website subscription" :platform="platform" live
        :detail="webSubscriptionStatus.text" :tone="webSubscriptionStatus.warning ? 'warning' : undefined"
      >
        <AppButton v-if="webSubscription?.canReplace && !returningFromCheckout" tone="secondary" size="sm" @click="openPaywall()">Use a different card</AppButton>
        <AppButton v-if="webSubscription?.canCancel && !returningFromCheckout && !confirmingCancel" tone="secondary" size="sm" @click="confirmingCancel = true">Stop renewal</AppButton>
        <template v-if="(webSubscription?.canCancel && confirmingCancel) || error" #body>
          <p v-if="error" role="status" aria-live="polite" class="text-xs text-error">{{ error }}</p>
          <div v-if="webSubscription?.canCancel && confirmingCancel" class="space-y-2">
            <p class="text-xs text-muted">Stop renewal? This period isn’t refunded; you keep Pro until {{ webPaidThrough }} and can subscribe again after that.</p>
            <div class="flex flex-wrap items-center gap-2">
              <AppButton tone="secondary" size="sm" :disabled="cancelling" @click="confirmingCancel = false">Keep subscription</AppButton>
              <AppButton tone="danger" size="sm" :loading="cancelling" @click="stopRenewal">Stop renewal</AppButton>
            </div>
          </div>
        </template>
      </SettingsRow>
    </Group>

    <!-- Web billing history: monthly renewals are listed here instead of emailed -->
    <Group v-if="channel === 'web' && webHistory.length" label="Billing history">
      <SettingsRow label="Billing history" title="Payments" :platform="platform">
        <template #body>
          <ul class="min-w-0 space-y-1.5">
            <li v-for="item in webHistory" :key="item.id" class="flex items-center justify-between gap-3 text-sm">
              <span class="min-w-0 text-muted">{{ new Date(item.processedAt).toLocaleDateString() }} · {{ historyLabel(item) }}</span>
              <span class="shrink-0 font-display tabular-nums" :class="item.status === 'failed' ? 'text-muted line-through' : 'text-highlighted'">
                {{ item.kind === 'refund' || item.kind === 'chargeback' ? '−' : '' }}{{ formatAmount(item.amountMinor, item.currency) }}
              </span>
            </li>
          </ul>
        </template>
      </SettingsRow>
    </Group>

    <!-- Usage tiles -->
    <div
      v-if="usageRows.length"
      :class="mobile ? 'mt-5 space-y-1.5' : 'grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40'"
    >
      <p v-if="mobile" class="mobile-section-label">Usage</p>
      <label v-else class="pt-2 text-sm font-medium text-highlighted">Usage</label>
      <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        <div
          v-for="row in usageRows" :key="row.label"
          class="rounded-card border border-default/60 p-3 space-y-1.5"
          :class="mobile ? 'bg-[var(--mobile-ledger-card)]' : 'bg-default/40'"
        >
          <div class="flex items-center justify-between gap-3 text-xs">
            <span class="font-medium text-highlighted">{{ row.label }}</span>
            <span :class="row.full ? 'text-warning' : row.color === 'success' ? 'text-highlighted' : 'text-muted'">{{ row.value }}</span>
          </div>
          <!-- Journal entries' full bar is decorative (no quota): hidden from assistive technology. -->
          <UProgress
            v-if="row.percent !== null" :model-value="row.percent" size="xs" :color="row.color"
            v-bind="row.color === 'success' ? { 'aria-hidden': 'true' } : { 'aria-label': `${row.label} used` }"
          />
        </div>
      </div>
    </div>


    <!-- Error state -->
    <UAlert v-if="error && !(showWebSubscription && webSubscriptionStatus)" color="error" variant="soft" :title="error" :class="mobile ? 'mt-5' : 'mt-4'" />

  </div>
</template>
