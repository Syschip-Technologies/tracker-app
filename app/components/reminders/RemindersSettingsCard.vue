<script setup lang="ts">
import { ref, onMounted, computed } from 'vue';
import { useReminders } from '~~/app/composables/useReminders';
import { useBilling } from '~~/app/composables/useBilling';
import { isTimeInQuietHours, type ReminderKind, type ReminderSchedule } from '~~/lib/domain/reminders';
import PaywallModal from '~/components/billing/PaywallModal.vue';

const { schedules, isLoading, fetchSchedules, createSchedule, updateSchedule, deleteSchedule } = useReminders();
const { isPro } = useBilling();

const paywallOpen = ref(false);
const paywallReason = ref<string | null>(null);
const createModalOpen = ref(false);

const formKind = ref<ReminderKind>('checkin');
const formTime = ref('20:00');
const formDays = ref<number[]>([0, 1, 2, 3, 4, 5, 6]);
const formTitle = ref('');
const formError = ref<string | null>(null);

const userTimezone = computed(() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
});

const isFormTimeQuiet = computed(() => isTimeInQuietHours(formTime.value));

onMounted(() => {
  fetchSchedules().catch(() => {});
});

function openPaywall(reason: string) {
  paywallReason.value = reason;
  paywallOpen.value = true;
}

function handleAddScheduleClick() {
  formError.value = null;
  if (!isPro.value) {
    const existingCheckin = schedules.value.find((s) => s.kind === 'checkin');
    if (existingCheckin) {
      openPaywall('reminder_schedules');
      return;
    }
  }
  formKind.value = 'checkin';
  formTime.value = '20:00';
  formDays.value = [0, 1, 2, 3, 4, 5, 6];
  formTitle.value = '';
  createModalOpen.value = true;
}

async function handleSaveSchedule() {
  formError.value = null;
  if (isTimeInQuietHours(formTime.value)) {
    formError.value = 'Quiet hours are 22:00 to 08:00. Please select a time between 08:00 and 21:59.';
    return;
  }

  try {
    await createSchedule({
      kind: formKind.value,
      title: formTitle.value || null,
      time: formTime.value,
      daysOfWeek: formDays.value,
      timezone: userTimezone.value,
      enabled: true
    });
    createModalOpen.value = false;
  } catch (err: any) {
    formError.value = err?.data?.message || err?.message || 'Failed to save reminder';
  }
}

async function handleToggleSchedule(schedule: ReminderSchedule) {
  if (!schedule.enabled && !isPro.value && schedule.kind !== 'checkin' && schedule.kind !== 'resurfacing') {
    openPaywall('reminder_schedules');
    return;
  }
  await updateSchedule(schedule.id, { enabled: !schedule.enabled });
}

const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
function toggleDay(day: number) {
  if (formDays.value.includes(day)) {
    if (formDays.value.length > 1) {
      formDays.value = formDays.value.filter((d) => d !== day);
    }
  } else {
    formDays.value = [...formDays.value, day].sort();
  }
}
</script>

<template>
  <div class="space-y-6">
    <div class="rounded-xl border border-[var(--ui-border)] p-4 sm:p-5 bg-[var(--ui-bg)] space-y-3">
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h4 class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Scheduled Reminders</h4>
          <p class="text-xs text-[var(--ui-text-muted)] mt-0.5">
            Receive gentle nudges for your daily check-in, weekly reflection, or active habits.
          </p>
        </div>
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          icon="i-lucide-plus"
          @click="handleAddScheduleClick"
        >
          Add Reminder
        </UButton>
      </div>

      <!-- Conservative delivery notice -->
      <div class="text-[11px] text-[var(--ui-text-muted)] bg-[var(--ui-bg-muted)] p-2.5 rounded-lg">
        <UIcon name="i-lucide-info" class="size-3.5 inline mr-1 text-muted" />
        Delivery budget: maximum 3 notifications per day with at least 60 minutes between messages. Quiet hours are 22:00 to 08:00.
      </div>
    </div>

    <!-- Schedules List -->
    <div v-if="schedules.length > 0" class="space-y-2.5">
      <div
        v-for="schedule in schedules"
        :key="schedule.id"
        class="rounded-xl border border-[var(--ui-border)] p-3.5 bg-[var(--ui-bg)] flex items-center justify-between gap-3"
      >
        <div class="space-y-1 min-w-0">
          <div class="flex items-center gap-2">
            <span class="font-medium text-sm text-[var(--ui-text-highlighted)]">
              {{ schedule.title || (schedule.kind === 'checkin' ? 'Daily Check-in' : schedule.kind === 'weekly_reflection' ? 'Weekly Reflection' : 'Habit Reminder') }}
            </span>
            <UBadge
              v-if="schedule.pausedDueToDowngrade"
              color="warning"
              variant="subtle"
              size="xs"
            >
              Paused (Pro)
            </UBadge>
          </div>
          <p class="text-xs text-[var(--ui-text-muted)]">
            {{ schedule.time }} · {{ schedule.daysOfWeek.length === 7 ? 'Every day' : `${schedule.daysOfWeek.length} days a week` }}
          </p>
        </div>

        <div class="flex items-center gap-2">
          <USwitch
            :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
            size="sm"
            @update:model-value="handleToggleSchedule(schedule)"
          />
          <UButton
            color="neutral"
            variant="ghost"
            size="sm"
            icon="i-lucide-trash-2"
            @click="deleteSchedule(schedule.id)"
          />
        </div>
      </div>
    </div>

    <div v-else-if="!isLoading" class="text-center py-8 text-xs text-[var(--ui-text-muted)] border border-dashed border-[var(--ui-border)] rounded-xl">
      No reminders configured yet. Click "Add Reminder" to get started.
    </div>

    <!-- Add Schedule Modal -->
    <UModal
      v-model:open="createModalOpen"
      title="New Reminder Schedule"
      :ui="{
        content: 'w-[calc(100vw-2rem)] max-w-md border-0 ring-0 shadow-2xl rounded-2xl bg-[var(--ui-bg)]',
        header: 'p-4 border-b border-[var(--ui-border)]',
        body: 'p-5 space-y-4',
        footer: 'p-4 border-t border-[var(--ui-border)] flex justify-end gap-2'
      }"
    >
      <template #body>
        <div class="space-y-4">
          <!-- Kind -->
          <div class="space-y-1">
            <label class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Reminder Kind</label>
            <select
              v-model="formKind"
              class="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 py-2 text-xs text-[var(--ui-text-highlighted)] focus:outline-none"
            >
              <option value="checkin">Daily Check-in (Free & Pro)</option>
              <option value="weekly_reflection" :disabled="!isPro">Weekly Reflection (Pro)</option>
              <option value="custom" :disabled="!isPro">Custom Reminder (Pro)</option>
            </select>
          </div>

          <!-- Time Input -->
          <div class="space-y-1">
            <label class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Time (24h)</label>
            <input
              v-model="formTime"
              type="time"
              class="w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 py-2 text-xs text-[var(--ui-text-highlighted)] focus:outline-none"
            >
            <p v-if="isFormTimeQuiet" class="text-[11px] text-amber-600 dark:text-amber-400">
              Quiet hours are 22:00 to 08:00. Reminders cannot be scheduled during this time.
            </p>
          </div>

          <!-- Weekday Selector -->
          <div class="space-y-1.5">
            <label class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Days of Week</label>
            <div class="flex gap-1.5">
              <button
                v-for="(label, dayIdx) in weekdayLabels"
                :key="dayIdx"
                type="button"
                class="size-8 rounded-lg text-xs font-bold transition-all"
                :class="formDays.includes(dayIdx)
                  ? 'bg-[var(--ui-primary)] text-[var(--ui-primary-foreground)]'
                  : 'border border-[var(--ui-border)] text-[var(--ui-text-muted)]'"
                @click="toggleDay(dayIdx)"
              >
                {{ label }}
              </button>
            </div>
          </div>

          <div v-if="formError" class="text-xs text-red-500 dark:text-red-400">
            {{ formError }}
          </div>
        </div>
      </template>

      <template #footer>
        <UButton color="neutral" variant="outline" size="sm" @click="createModalOpen = false">
          Cancel
        </UButton>
        <UButton
          color="primary"
          variant="solid"
          size="sm"
          :disabled="isFormTimeQuiet"
          @click="handleSaveSchedule"
        >
          Save Reminder
        </UButton>
      </template>
    </UModal>

    <!-- Paywall Modal -->
    <PaywallModal
      v-model:open="paywallOpen"
      :reason="paywallReason"
    />
  </div>
</template>
