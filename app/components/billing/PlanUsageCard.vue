<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useBilling } from '~~/app/composables/useBilling';
import { formatBytes } from '~~/lib/domain/billing';
import PaywallModal from './PaywallModal.vue';

const { status, isLoading, isPro, usage, error, fetchStatus, manageSubscription } = useBilling();
const sources = computed(() => [...new Set(status.value?.subscriptions.map((subscription) => subscription.source) ?? [])]);
const paywallOpen = ref(false);
const paywallReason = ref<string | null>(null);

onMounted(() => {
  if (!status.value) {
    fetchStatus().catch(() => {});
  }
});

function openPaywall(reason?: string) {
  paywallReason.value = reason || null;
  paywallOpen.value = true;
}

</script>

<template>
  <div class="space-y-6">
    <!-- Subscription Status Card -->
    <div class="rounded-xl border border-[var(--ui-border)] p-4 sm:p-5 bg-[var(--ui-bg)]">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div class="space-y-1">
          <div class="flex items-center gap-2.5">
            <span class="text-sm font-semibold text-[var(--ui-text-muted)]">Current Plan</span>
            <UBadge
              :color="isPro ? 'primary' : 'neutral'"
              :variant="isPro ? 'solid' : 'subtle'"
              size="sm"
              class="font-bold uppercase tracking-wider text-[11px]"
            >
              {{ !status ? 'Loading' : status.accessStatus === 'verification_unavailable' ? 'Unverified' : status.accessStatus === 'purchase_pending' ? 'Syncing' : isPro ? 'Pro' : 'Free' }}
            </UBadge>
          </div>
          <p class="text-xs text-[var(--ui-text-muted)]">
            <template v-if="!status">Loading your plan and usage…</template>
            <template v-else-if="status.accessStatus === 'verification_unavailable'">
              Purchases could not be verified. Refresh to try again; your existing history stays available.
            </template>
            <template v-else-if="status.accessStatus === 'purchase_pending'">Purchase received. Syncing access…</template>
            <template v-else-if="isPro">
              Subscribed via {{ status?.source || 'web' }}
              <span v-if="status.subscriptionState === 'trial' && status.trialEndsAt">
                · Trial ends {{ new Date(status.trialEndsAt).toLocaleDateString() }}
              </span>
              <span v-else-if="status?.currentPeriodEndsAt">
                · {{ status.cancelAtPeriodEnd ? 'Access until' : 'Renews' }} {{ new Date(status.currentPeriodEndsAt).toLocaleDateString() }}
              </span>
            </template>
            <template v-else>
              Limited to 3 habits, 8 story items, 250 MB media, and 1 daily reminder.
            </template>
          </p>
        </div>

        <div class="flex items-center gap-2">
          <UButton
            v-if="status?.accessStatus === 'confirmed_free'"
            color="primary"
            variant="solid"
            size="sm"
            icon="i-lucide-sparkles"
            @click="openPaywall()"
          >
            Upgrade to Pro
          </UButton>
          <UButton
            v-for="source in sources" :key="source" color="neutral" variant="outline" size="sm"
            @click="manageSubscription(source)">
            Manage {{ source === 'apple' ? 'Apple' : source === 'google' ? 'Google Play' : 'Paddle' }}
          </UButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-refresh-cw"
            aria-label="Refresh purchases and usage"
            :loading="isLoading"
            @click="fetchStatus(true)"
          />
        </div>
      </div>
      <p v-if="error" role="status" class="mt-3 text-sm text-[var(--ui-text-muted)]">{{ error }}</p>
    </div>

    <!-- Usage Metrics -->
    <div v-if="usage" class="space-y-4">
      <h4 class="text-xs font-bold uppercase tracking-wider text-[var(--ui-text-muted)]">
        Resource Usage & Limits
      </h4>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <!-- Active Habits -->
        <div class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-[var(--ui-text-highlighted)]">Active Habits</span>
            <span class="text-[var(--ui-text-muted)] font-mono">
              {{ usage?.activeHabits?.used ?? 0 }} / {{ usage?.activeHabits?.limit ?? 3 }}
            </span>
          </div>
          <UProgress
            v-if="usage.activeHabits.used <= usage.activeHabits.limit"
            :model-value="usage?.activeHabits ? Math.min(100, Math.round((usage.activeHabits.used / usage.activeHabits.limit) * 100)) : 0"
            size="sm"
            :color="(usage?.activeHabits?.used ?? 0) >= (usage?.activeHabits?.limit ?? 3) ? 'warning' : 'primary'"
          />
          <p v-else class="text-xs text-warning">{{ usage.activeHabits.used - usage.activeHabits.limit }} over the current allowance. Archive a habit or upgrade before adding another.</p>
        </div>

        <!-- Story Items -->
        <div class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-[var(--ui-text-highlighted)]">Story Items</span>
            <span class="text-[var(--ui-text-muted)] font-mono">
              {{ usage?.storyItems?.used ?? 0 }} / {{ usage?.storyItems?.limit ?? 8 }}
            </span>
          </div>
          <UProgress
            v-if="usage.storyItems.used <= usage.storyItems.limit"
            :model-value="usage?.storyItems ? Math.min(100, Math.round((usage.storyItems.used / usage.storyItems.limit) * 100)) : 0"
            size="sm"
            :color="(usage?.storyItems?.used ?? 0) >= (usage?.storyItems?.limit ?? 8) ? 'warning' : 'primary'"
          />
          <p v-else class="text-xs text-warning">{{ usage.storyItems.used - usage.storyItems.limit }} over the current allowance. Existing Story items remain available.</p>
        </div>

        <!-- Media Storage -->
        <div class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-[var(--ui-text-highlighted)]">Media Storage</span>
            <span class="text-[var(--ui-text-muted)] font-mono">
              {{ formatBytes(usage.storageBytes.usedBytes) }} used<span v-if="usage.storageBytes.reservedBytes"> + {{ formatBytes(usage.storageBytes.reservedBytes) }} reserved</span> / {{ formatBytes(usage.storageBytes.limitBytes) }}
            </span>
          </div>
          <UProgress
            v-if="usage.storageBytes.totalChargedBytes <= usage.storageBytes.limitBytes"
            :model-value="usage?.storageBytes ? Math.min(100, Math.round((usage.storageBytes.totalChargedBytes / usage.storageBytes.limitBytes) * 100)) : 0"
            size="sm"
            :color="(usage?.storageBytes?.usedBytes ?? 0) >= (usage?.storageBytes?.limitBytes ?? 262144000) ? 'warning' : 'primary'"
          />
          <p v-else class="text-xs text-warning">{{ formatBytes(usage.storageBytes.totalChargedBytes - usage.storageBytes.limitBytes) }} over the current allowance. Existing media remains available.</p>
        </div>
      </div>
      <p v-if="usage.activeHabits.used > usage.activeHabits.limit || usage.storyItems.used > usage.storyItems.limit || usage.storageBytes.totalChargedBytes > usage.storageBytes.limitBytes" class="text-sm text-[var(--ui-text-muted)]">
        You are above your current allowance. Existing history stays available to read, edit, export and delete; reduce usage or upgrade before adding more.
      </p>
      <p class="text-sm text-[var(--ui-text-muted)]">
        Storage includes previews and keeps pending cleanup charged until deletion is confirmed.
      </p>
    </div>

    <!-- Account data has one owner so status/deletion behavior cannot drift. -->
    <div class="rounded-xl border border-[var(--ui-border)] p-4 sm:p-5 bg-[var(--ui-bg)] space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Your data and account</h4>
          <p class="text-xs text-[var(--ui-text-muted)] mt-0.5">
            Create a portable ZIP export or permanently delete your account. Available on every plan.
          </p>
        </div>
        <UButton
          to="/app/settings/data"
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-chevron-right"
        >
          Open account data
        </UButton>
      </div>
    </div>

    <!-- Paywall Modal -->
    <PaywallModal
      v-model:open="paywallOpen"
      :reason="paywallReason"
      @success="fetchStatus(true)"
    />
  </div>
</template>
