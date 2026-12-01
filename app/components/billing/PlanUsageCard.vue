<script setup lang="ts">
import { ref, onMounted, onBeforeUnmount, computed } from 'vue';
import { PLAN_LIMITS, isUnlimitedCount } from '~~/lib/domain/billing';
import { formatWebMoney } from '~~/lib/domain/webBilling';
import { useBilling } from '~~/app/composables/useBilling';

defineProps<{ mobile?: boolean }>();

const { status, isLoading, isPro, usage, error, pendingPurchase, fetchStatus, manageSubscription, channel,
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
  try { await cancelWebSubscription(); confirmingCancel.value = false; } finally { cancelling.value = false; }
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
  if (access.archived.value) return 'View and export your data. Get Pro to add or edit.';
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
const needsRecheck = computed(() => Boolean(error.value) || !status.value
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

</script>

<template>
  <div>
    <!-- Current Plan Row -->
    <MobileRowGroup v-if="mobile" label="Plan">
      <MobileSettingsControlRow :title="access.planLabel.value" :detail="planDetail" :icon="isPro ? 'i-lucide-crown' : undefined">
        <div class="flex items-center gap-3">
          <UButton
            v-if="access.canBuy.value"
            color="primary"
            variant="solid"
            icon="i-lucide-crown"
            label="Get Pro"
            class="min-h-11 rounded-full"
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
            @click="fetchStatus(true).catch(() => undefined)"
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
            @click="fetchStatus(true).catch(() => undefined)"
          />
        </div>
      </div>
    </div>

    <!-- Web subscription (Razorpay; Cashfree when selected) -->
    <div
      v-if="showWebSubscription"
      class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="text-sm font-medium text-highlighted">Subscription</label>
      <div class="min-w-0 space-y-2">
        <p v-if="returningFromCheckout" class="text-sm text-muted" role="status">Confirming your payment… Do not pay again.</p>
        <template v-else-if="webSubscription">
          <p v-if="webSubscription.state === 'checkout'" class="text-sm text-muted">Payment is processing. This can take a few minutes; do not pay again.</p>
          <p v-else-if="webSubscription.state === 'grace' && webSubscription.paymentIssue === 'none'" class="text-sm text-muted">
            Your renewal is processing. Pro continues in the meantime.
          </p>
          <p v-else-if="webSubscription.state === 'grace' && webSubscription.paymentIssue === 'halted'" class="text-sm text-warning">
            Your renewal payment failed after several attempts. Use a different card to keep Pro after {{ new Date(webSubscription.graceEndsAt!).toLocaleDateString() }}.
          </p>
          <p v-else-if="webSubscription.state === 'grace'" class="text-sm text-warning">
            Your last renewal payment failed. It's retried automatically, and you can update your card from the payment email; Pro continues until {{ new Date(webSubscription.graceEndsAt!).toLocaleDateString() }}.
          </p>
          <p v-else-if="webSubscription.state === 'on_hold'" class="text-sm text-warning">Renewal payment failed. Subscribe again with a different card to restore Pro.</p>
          <p v-else-if="webSubscription.autoRenew" class="text-sm text-muted">Renews {{ webPaidThrough }} ({{ webSubscription.cadence === 'annual' ? 'yearly' : 'monthly' }}).</p>
          <p v-else class="text-sm text-muted">Renewal stopped. Pro continues until {{ webPaidThrough }}.</p>
          <AppButton v-if="webSubscription.canReplace" tone="secondary" size="sm" @click="openPaywall()">
            Use a different card
          </AppButton>
          <div v-if="webSubscription.canCancel" class="flex flex-wrap items-center gap-2">
            <template v-if="confirmingCancel">
              <span class="text-xs text-muted">Stop renewal? Cancelling does not refund this period; you keep Pro until {{ webPaidThrough }} and can subscribe again after that.</span>
              <AppButton tone="secondary" size="sm" :disabled="cancelling" @click="confirmingCancel = false">Keep subscription</AppButton>
              <AppButton tone="danger" size="sm" :loading="cancelling" @click="stopRenewal">Stop renewal</AppButton>
            </template>
            <AppButton v-else tone="secondary" size="sm" @click="confirmingCancel = true">Stop renewal</AppButton>
          </div>
          <p v-if="error" role="status" class="text-xs text-error">{{ error }}</p>
        </template>
      </div>
    </div>

    <!-- Web billing history: monthly renewals are listed here instead of emailed -->
    <div v-if="channel === 'web' && webHistory.length" class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="text-sm font-medium text-highlighted">Billing history</label>
      <ul class="min-w-0 space-y-1.5">
        <li v-for="item in webHistory" :key="item.id" class="flex items-center justify-between gap-3 text-sm">
          <span class="min-w-0 text-muted">{{ new Date(item.processedAt).toLocaleDateString() }} · {{ historyLabel(item) }}</span>
          <span class="shrink-0 font-display tabular-nums" :class="item.status === 'failed' ? 'text-muted line-through' : 'text-highlighted'">
            {{ item.kind === 'refund' || item.kind === 'chargeback' ? '−' : '' }}{{ formatAmount(item.amountMinor, item.currency) }}
          </span>
        </li>
      </ul>
    </div>

    <!-- Usage Metrics Row -->
    <div v-if="usage" class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="pt-2 text-sm font-medium text-highlighted">Usage</label>

      <div class="space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <!-- Active Habits -->
          <div class="rounded-card border border-default/60 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Active Habits</span>
              <span v-if="isUnlimitedCount(usage.activeHabits.limit)" class="text-muted">{{ usage.activeHabits.used }} · Unlimited</span>
              <span v-else class="text-muted">
                <span :class="usage.activeHabits.used > usage.activeHabits.limit ? 'text-warning' : undefined">
                  {{ usage?.activeHabits?.used ?? 0 }}
                </span>
                / {{ usage?.activeHabits?.limit ?? 3 }}
              </span>
            </div>
            <UProgress
              v-if="!isUnlimitedCount(usage.activeHabits.limit)"
              :model-value="usage?.activeHabits ? Math.min(100, Math.round((usage.activeHabits.used / usage.activeHabits.limit) * 100)) : 0"
              size="xs"
              :color="(usage?.activeHabits?.used ?? 0) >= (usage?.activeHabits?.limit ?? 3) ? 'warning' : 'primary'"
            />
          </div>

          <!-- Story Items -->
          <div class="rounded-card border border-default/60 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Story Items</span>
              <span v-if="isUnlimitedCount(usage.storyItems.limit)" class="text-muted">{{ usage.storyItems.used }} · Unlimited</span>
              <span v-else class="text-muted">
                <span :class="usage.storyItems.used > usage.storyItems.limit ? 'text-warning' : undefined">
                  {{ usage?.storyItems?.used ?? 0 }}
                </span>
                / {{ usage?.storyItems?.limit ?? 8 }}
              </span>
            </div>
            <UProgress
              v-if="!isUnlimitedCount(usage.storyItems.limit)"
              :model-value="usage?.storyItems ? Math.min(100, Math.round((usage.storyItems.used / usage.storyItems.limit) * 100)) : 0"
              size="xs"
              :color="(usage?.storyItems?.used ?? 0) >= (usage?.storyItems?.limit ?? 8) ? 'warning' : 'primary'"
            />
          </div>

          <!-- Media Storage -->
          <div class="rounded-card border border-default/60 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Media Storage</span>
              <span class="text-muted">
                <span :class="usage.storageBytes.totalChargedBytes > usage.storageBytes.limitBytes ? 'text-warning' : undefined">
                  {{ formatStorageGb(usage.storageBytes.totalChargedBytes) }}
                </span>
                / {{ formatStorageGb(usage.storageBytes.limitBytes) }} GB
              </span>
            </div>
            <UProgress
              :model-value="usage?.storageBytes ? Math.min(100, Math.round((usage.storageBytes.totalChargedBytes / usage.storageBytes.limitBytes) * 100)) : 0"
              size="xs"
              :color="(usage?.storageBytes?.totalChargedBytes ?? 0) >= (usage?.storageBytes?.limitBytes ?? PLAN_LIMITS.trial.maxStorageBytes) ? 'warning' : 'primary'"
            />
          </div>

          <!-- Journal Entries -->
          <div class="rounded-card border border-default/60 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="font-medium text-highlighted">Journal entries</span>
              <span class="text-highlighted">Unlimited</span>
            </div>
            <UProgress :model-value="100" size="xs" color="success" />
          </div>
        </div>

      </div>
    </div>

    <!-- Error state -->
    <UAlert v-if="error" color="error" variant="soft" :title="error" />

  </div>
</template>
