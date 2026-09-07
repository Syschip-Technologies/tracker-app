<script setup lang="ts">
import { ref, onMounted } from 'vue';
import { useBilling } from '~~/app/composables/useBilling';
import { formatBytes } from '~~/lib/domain/billing';
import PaywallModal from './PaywallModal.vue';

const { status, isLoading, isPro, usage, fetchStatus } = useBilling();
const paywallOpen = ref(false);
const paywallReason = ref<string | null>(null);
const isExporting = ref(false);

onMounted(() => {
  if (!status.value) {
    fetchStatus().catch(() => {});
  }
});

function openPaywall(reason?: string) {
  paywallReason.value = reason || null;
  paywallOpen.value = true;
}

async function handleExport() {
  if (isExporting.value) return;
  isExporting.value = true;
  try {
    const res = await fetch('/api/account/export', { credentials: 'include' });
    if (!res.ok) throw new Error('Export failed');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tracker-export-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  } catch (err) {
    console.error('Account export failed:', err);
  } finally {
    isExporting.value = false;
  }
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
              {{ isPro ? 'Pro' : 'Free' }}
            </UBadge>
          </div>
          <p class="text-xs text-[var(--ui-text-muted)]">
            <template v-if="isPro">
              Subscribed via {{ status?.source || 'web' }}
              <span v-if="status?.currentPeriodEndsAt">
                · Renews {{ new Date(status.currentPeriodEndsAt).toLocaleDateString() }}
              </span>
            </template>
            <template v-else>
              Limited to 3 habits, 8 story items, 250 MB media, and 1 daily reminder.
            </template>
          </p>
        </div>

        <div class="flex items-center gap-2">
          <UButton
            v-if="!isPro"
            color="primary"
            variant="solid"
            size="sm"
            icon="i-lucide-sparkles"
            @click="openPaywall()"
          >
            Upgrade to Pro
          </UButton>
          <UButton
            v-else
            color="neutral"
            variant="outline"
            size="sm"
            icon="i-lucide-external-link"
            to="https://app.revenuecat.com"
            target="_blank"
          >
            Manage Subscription
          </UButton>
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-refresh-cw"
            :loading="isLoading"
            @click="fetchStatus(true)"
          />
        </div>
      </div>
    </div>

    <!-- Usage Metrics -->
    <div class="space-y-4">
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
            :model-value="usage?.activeHabits ? Math.min(100, Math.round((usage.activeHabits.used / usage.activeHabits.limit) * 100)) : 0"
            size="sm"
            :color="(usage?.activeHabits?.used ?? 0) >= (usage?.activeHabits?.limit ?? 3) ? 'warning' : 'primary'"
          />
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
            :model-value="usage?.storyItems ? Math.min(100, Math.round((usage.storyItems.used / usage.storyItems.limit) * 100)) : 0"
            size="sm"
            :color="(usage?.storyItems?.used ?? 0) >= (usage?.storyItems?.limit ?? 8) ? 'warning' : 'primary'"
          />
        </div>

        <!-- Media Storage -->
        <div class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-[var(--ui-text-highlighted)]">Media Storage</span>
            <span class="text-[var(--ui-text-muted)] font-mono">
              {{ formatBytes(usage?.storageBytes?.usedBytes ?? 0) }} / {{ formatBytes(usage?.storageBytes?.limitBytes ?? 262144000) }}
            </span>
          </div>
          <UProgress
            :model-value="usage?.storageBytes ? Math.min(100, Math.round((usage.storageBytes.usedBytes / usage.storageBytes.limitBytes) * 100)) : 0"
            size="sm"
            :color="(usage?.storageBytes?.usedBytes ?? 0) >= (usage?.storageBytes?.limitBytes ?? 262144000) ? 'warning' : 'primary'"
          />
        </div>

        <!-- Reminders -->
        <div class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] space-y-2">
          <div class="flex items-center justify-between text-xs">
            <span class="font-medium text-[var(--ui-text-highlighted)]">Reminder Schedules</span>
            <span class="text-[var(--ui-text-muted)] font-mono">
              {{ (usage?.reminderSchedules?.accountSchedulesUsed ?? 0) + (usage?.reminderSchedules?.habitSchedulesUsed ?? 0) }} / {{ (usage?.reminderSchedules?.accountSchedulesLimit ?? 1) + (usage?.reminderSchedules?.habitSchedulesLimit ?? 0) }}
            </span>
          </div>
          <UProgress
            :model-value="usage?.reminderSchedules ? Math.min(100, Math.round(((usage.reminderSchedules.accountSchedulesUsed + usage.reminderSchedules.habitSchedulesUsed) / Math.max(1, usage.reminderSchedules.accountSchedulesLimit + usage.reminderSchedules.habitSchedulesLimit)) * 100)) : 0"
            size="sm"
            color="primary"
          />
        </div>
      </div>
    </div>

    <!-- Data Portability / Export Section -->
    <div class="rounded-xl border border-[var(--ui-border)] p-4 sm:p-5 bg-[var(--ui-bg)] space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h4 class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Export Account Data</h4>
          <p class="text-xs text-[var(--ui-text-muted)] mt-0.5">
            Download your journal entries, habits, story data, and media manifest as JSON. Always available on all plans.
          </p>
        </div>
        <UButton
          color="neutral"
          variant="outline"
          size="sm"
          icon="i-lucide-download"
          :loading="isExporting"
          @click="handleExport"
        >
          Download JSON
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
