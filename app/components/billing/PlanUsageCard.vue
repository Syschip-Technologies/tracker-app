<script setup lang="ts">
import { ref, onMounted, computed, watch } from 'vue';
import type { BillingStatusResponse, PlanId } from '~~/lib/domain/billing';
import { useBilling } from '~~/app/composables/useBilling';
import PaywallModal from './PaywallModal.vue';

const { status, isLoading, isPro, usage, error, fetchStatus, manageSubscription } = useBilling();
const appApi = useAppApi();
const toast = useToast();
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]);
const paywallOpen = ref(false);
const paywallReason = ref<string | null>(null);
const isDevelopment = import.meta.dev;
const developmentPlan = ref<PlanId>('free');
const isSavingDevelopmentPlan = ref(false);
const developmentPlanOptions = [
  { label: 'Free', value: 'free' },
  { label: 'Pro', value: 'pro' }
];

watch(() => status.value?.plan, (plan) => {
  if (plan) developmentPlan.value = plan;
}, { immediate: true });

function formatStorageMbGb(bytes: number, decimals = 1): string {
  if (bytes <= 0) return '0 MB';
  const mb = bytes / 1_000_000;
  if (mb >= 1000) {
    const gb = bytes / 1_000_000_000;
    return `${Number.parseFloat(gb.toFixed(decimals))} GB`;
  }
  return `${Number.parseFloat(mb.toFixed(decimals))} MB`;
}

onMounted(() => {
  if (!status.value) {
    fetchStatus().catch(() => {});
  }
});

function openPaywall(reason?: string) {
  paywallReason.value = reason || null;
  paywallOpen.value = true;
}

async function applyDevelopmentPlan() {
  isSavingDevelopmentPlan.value = true;
  try {
    status.value = await appApi.fetchApi<BillingStatusResponse>('/api/dev/billing-plan', {
      method: 'PUT',
      body: { plan: developmentPlan.value }
    });
    toast.add({ title: `Current account set to ${developmentPlan.value === 'pro' ? 'Pro' : 'Free'}` });
  } catch (cause: any) {
    toast.add({
      title: 'Could not change test plan',
      description: cause?.data?.statusMessage || cause?.message,
      color: 'error'
    });
  } finally {
    isSavingDevelopmentPlan.value = false;
  }
}

</script>

<template>
  <div>
    <!-- Current Plan Row -->
    <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="text-sm font-medium text-highlighted">Plan</label>
      <div class="flex items-center justify-between gap-3">
        <div class="space-y-1">
          <div class="flex items-center gap-2">
            <UBadge
              :color="isPro ? 'primary' : 'neutral'"
              :variant="isPro ? 'solid' : 'subtle'"
              size="sm"
              class="font-bold uppercase tracking-wider text-[11px]"
            >
              {{ !status ? 'Loading' : status.accessStatus === 'verification_unavailable' ? 'Unverified' : status.accessStatus === 'purchase_pending' ? 'Syncing' : isPro ? 'Pro' : 'Free' }}
            </UBadge>
          </div>
          <p v-if="status && isPro && status.source" class="text-xs text-muted">
            Subscribed via {{ status.source }}
            <span v-if="status.subscriptionState === 'trial' && status.trialEndsAt">
              · Trial ends {{ new Date(status.trialEndsAt).toLocaleDateString() }}
            </span>
            <span v-else-if="status?.currentPeriodEndsAt">
              · {{ status.cancelAtPeriodEnd ? 'Access until' : 'Renews' }} {{ new Date(status.currentPeriodEndsAt).toLocaleDateString() }}
            </span>
          </p>
          <p v-else-if="status?.accessStatus === 'verification_unavailable'" class="text-xs text-muted">
            Purchases could not be verified. Refresh to try again.
          </p>
        </div>

        <div class="flex items-center justify-end gap-2 shrink-0">
          <AppButton
            v-if="status?.accessStatus === 'confirmed_free'"
            size="sm"
            @click="openPaywall()"
          >
            <UIcon name="i-lucide-crown" class="size-4" />
            <span>Upgrade to Pro</span>
          </AppButton>
          <AppButton
            v-for="source in sources"
            :key="source"
            tone="secondary"
            size="sm"
            @click="manageSubscription(source)"
          >
            Manage {{ source === 'apple' ? 'Apple' : source === 'google' ? 'Google Play' : 'Paddle' }}
          </AppButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="xs"
            icon="i-lucide-refresh-cw"
            aria-label="Refresh purchases and usage"
            :loading="isLoading"
            @click="fetchStatus(true)"
          />
        </div>
      </div>
    </div>

    <!-- Development-only Plan Override -->
    <div v-if="isDevelopment" class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="text-sm font-medium text-highlighted">Test plan</label>
      <div class="flex flex-wrap items-center gap-2">
        <USelect
          v-model="developmentPlan"
          :items="developmentPlanOptions"
          value-key="value"
          label-key="label"
          size="sm"
          class="w-28"
          aria-label="Plan for the current account"
        />
        <AppButton
          tone="secondary"
          size="sm"
          :loading="isSavingDevelopmentPlan"
          :disabled="developmentPlan === status?.plan"
          @click="applyDevelopmentPlan"
        >
          Apply
        </AppButton>
        <span class="text-xs text-muted">Current account only</span>
      </div>
    </div>

    <!-- Usage Metrics Row -->
    <div v-if="usage" class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
      <label class="pt-2 text-sm font-medium text-highlighted">Usage</label>

      <div class="space-y-3">
        <div class="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
          <!-- Active Habits -->
          <div class="rounded-lg border border-default/70 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Active Habits</span>
              <span class="text-muted">
                {{ usage?.activeHabits?.used ?? 0 }} / {{ usage?.activeHabits?.limit ?? 3 }}
              </span>
            </div>
            <UProgress
              v-if="usage.activeHabits.used <= usage.activeHabits.limit"
              :model-value="usage?.activeHabits ? Math.min(100, Math.round((usage.activeHabits.used / usage.activeHabits.limit) * 100)) : 0"
              size="xs"
              :color="(usage?.activeHabits?.used ?? 0) >= (usage?.activeHabits?.limit ?? 3) ? 'warning' : 'primary'"
            />
            <p v-else class="text-xs text-warning">{{ usage.activeHabits.used - usage.activeHabits.limit }} over limit.</p>
          </div>

          <!-- Story Items -->
          <div class="rounded-lg border border-default/70 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Story Items</span>
              <span class="text-muted">
                {{ usage?.storyItems?.used ?? 0 }} / {{ usage?.storyItems?.limit ?? 8 }}
              </span>
            </div>
            <UProgress
              v-if="usage.storyItems.used <= usage.storyItems.limit"
              :model-value="usage?.storyItems ? Math.min(100, Math.round((usage.storyItems.used / usage.storyItems.limit) * 100)) : 0"
              size="xs"
              :color="(usage?.storyItems?.used ?? 0) >= (usage?.storyItems?.limit ?? 8) ? 'warning' : 'primary'"
            />
            <p v-else class="text-xs text-warning">{{ usage.storyItems.used - usage.storyItems.limit }} over limit.</p>
          </div>

          <!-- Media Storage -->
          <div class="rounded-lg border border-default/70 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between text-xs">
              <span class="font-medium text-highlighted">Media Storage</span>
              <span class="text-muted">
                {{ formatStorageMbGb(usage.storageBytes.usedBytes) }}<span v-if="usage.storageBytes.reservedBytes"> + {{ formatStorageMbGb(usage.storageBytes.reservedBytes) }} reserved</span> / {{ formatStorageMbGb(usage.storageBytes.limitBytes) }}
              </span>
            </div>
            <UProgress
              v-if="usage.storageBytes.totalChargedBytes <= usage.storageBytes.limitBytes"
              :model-value="usage?.storageBytes ? Math.min(100, Math.round((usage.storageBytes.totalChargedBytes / usage.storageBytes.limitBytes) * 100)) : 0"
              size="xs"
              :color="(usage?.storageBytes?.usedBytes ?? 0) >= (usage?.storageBytes?.limitBytes ?? 262144000) ? 'warning' : 'primary'"
            />
            <p v-else class="text-xs text-warning">{{ formatStorageMbGb(usage.storageBytes.totalChargedBytes - usage.storageBytes.limitBytes) }} over limit.</p>
          </div>

          <!-- Journal Entries -->
          <div class="rounded-lg border border-default/70 bg-default/40 p-3 space-y-1.5">
            <div class="flex items-center justify-between gap-3 text-xs">
              <span class="font-medium text-highlighted">Journal entries</span>
              <span class="font-medium text-highlighted">Unlimited</span>
            </div>
            <p class="text-xs text-muted">Included on Free and Pro.</p>
          </div>
        </div>

        <p v-if="usage.activeHabits.used > usage.activeHabits.limit || usage.storyItems.used > usage.storyItems.limit || usage.storageBytes.totalChargedBytes > usage.storageBytes.limitBytes" class="text-xs text-warning">
          You are above your allowance. Reduce usage or upgrade to add more items.
        </p>
      </div>
    </div>

    <!-- Error state -->
    <UAlert v-if="error" color="error" variant="soft" :title="error" />

    <!-- Paywall Modal -->
    <PaywallModal
      v-model:open="paywallOpen"
      :reason="paywallReason"
      @success="fetchStatus(true)"
    />
  </div>
</template>
