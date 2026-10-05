<script setup lang="ts">
import type { useHabitReminderEditor } from '~/composables/useHabitReminderEditor'
import { orderWeekdayLabels } from '~~/lib/domain/weekStart'

const props = defineProps<{
  editor: ReturnType<typeof useHabitReminderEditor>; disabled?: boolean
  goal?: { trackingMode: string; direction?: string | null; oncePerDay?: boolean; unit?: string; interval?: number }
}>()
const { isNative, useMobileShell } = useMobileShellRuntime()
const { weekStartsOn } = useUserPreferences()
const headingId = useId()
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const weekdayOrder = computed(() => orderWeekdayLabels([0, 1, 2, 3, 4, 5, 6] as const, weekStartsOn.value))
// Access the editor's refs directly to avoid false vue/no-mutating-props warnings on ref.value writes.
const editor = computed(() => props.editor)
function toggleDay(day: number) {
  const days = editor.value.daysOfWeek.value
  if (days.includes(day)) {
    if (days.length > 1) {
      editor.value.daysOfWeek.value = days.filter(value => value !== day)
    }
  } else {
    editor.value.daysOfWeek.value = [...days, day].sort()
  }
}
</script>

<template>
  <section :aria-labelledby="headingId" class="min-w-0 space-y-4">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h3 :id="headingId" class="font-display text-base font-semibold leading-tight text-highlighted">Reminder</h3>
        <p class="text-xs text-muted">Daily or recurring push notifications</p>
      </div>
      <USwitch
        v-model="editor.enabled.value"
        :disabled="disabled || editor.loading.value || !editor.ready.value"
        :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
        aria-label="Enable habit reminder"
        class="shrink-0"
      />
    </div>

    <p v-if="!isNative && editor.ready.value && editor.enabled.value" class="inline-flex max-w-full items-start gap-2 rounded-lg border border-default/60 bg-default/30 px-3 py-2 text-xs text-muted">
      <UIcon name="i-lucide-info" class="mt-0.5 size-3.5 shrink-0 text-dimmed" />
      <span class="min-w-0 break-words">
        {{ editor.deliveryOptIn.value ? 'Receive reminders in the iOS or Android app.' : 'Enable notifications in the iOS or Android app to receive reminders.' }}
      </span>
    </p>

    <template v-if="editor.loading.value">
      <USkeleton class="h-24 w-full rounded-lg" />
    </template>

    <!-- Load error / not ready -->
    <template v-else-if="!editor.ready.value">
      <div class="flex items-center justify-between gap-3 rounded-lg border border-error/30 bg-error/10 p-3 text-sm text-error">
        <p role="alert">{{ editor.error.value || 'Reminder unavailable.' }}</p>
        <AppButton tone="secondary" size="xs" :disabled="disabled" @click="editor.reload()">Reload</AppButton>
      </div>
    </template>

    <!-- Ready -->
    <template v-else>
      <div v-if="editor.enabled.value" class="space-y-4 pt-1">
        <HabitReminderModeControl v-model="editor.habitReminderMode.value" :disabled="disabled" :goal="goal" />
        <!-- Uses the account's selected time zone. -->
        <div>
          <div class="rounded-lg border border-default/70 bg-default/40 p-3 transition-colors focus-within:border-primary/50">
            <div class="flex items-center justify-between gap-2 pb-1.5">
              <label for="habit-reminder-time-input" class="text-xs font-semibold text-highlighted">Local time</label>
            </div>
            <UInput
              id="habit-reminder-time-input"
              v-model="editor.time.value"
              type="time"
              aria-label="Habit reminder time"
              :disabled="disabled"
              variant="none"
              class="w-full bg-transparent p-0 font-medium text-highlighted"
              :ui="{ base: useMobileShell ? 'min-h-10' : undefined }"
            />
            <p v-if="editor.timeError.value" class="mt-1.5 text-xs text-error">{{ editor.timeError.value }}</p>
          </div>

        </div>

        <!-- Days of Week (Matching OptionsModal RemindersSettingsCard button style) -->
        <fieldset v-if="editor.habitReminderMode.value === 'selected_days'" :disabled="disabled" class="space-y-2">
          <div class="flex items-center justify-between">
            <legend class="text-xs font-semibold text-highlighted">Days</legend>
            <span class="text-[11px] text-muted">
              {{ editor.daysOfWeek.value.length === 7 ? 'Every day' : `${editor.daysOfWeek.value.length} days selected` }}
            </span>
          </div>
          <div class="flex flex-wrap gap-1.5">
            <button
              v-for="day in weekdayOrder"
              :key="day"
              type="button"
              class="size-9 rounded-lg text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              :class="editor.daysOfWeek.value.includes(day)
                ? 'border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] text-[color:var(--app-soft-primary-text)] shadow-xs font-bold'
                : 'border border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-muted hover:text-default'"
              :aria-label="weekdays[day]"
              :aria-pressed="editor.daysOfWeek.value.includes(day)"
              @click="toggleDay(day)"
            >
              {{ weekdays[day].slice(0, useMobileShell ? 1 : 3) }}
            </button>
          </div>
          <p v-if="editor.daysError.value" role="alert" class="text-xs text-error">{{ editor.daysError.value }}</p>
        </fieldset>

        <!-- Notification permission card -->
        <div
          v-if="isNative && (!editor.deliveryOptIn.value || editor.permissionPending.value)"
          class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-default/70 bg-default/40 p-3"
        >
          <div class="min-w-0 space-y-0.5">
            <p class="text-xs font-semibold text-highlighted">Notification delivery</p>
            <p role="status" class="text-xs text-muted">
              {{ editor.permissionMessage.value || (!editor.deliveryOptIn.value ? 'Enables push delivery for all reminders across your account.' : 'Delivery active.') }}
            </p>
          </div>
          <AppButton
            tone="secondary"
            size="xs"
            :loading="editor.permissionPending.value"
            :disabled="disabled"
            class="shrink-0 self-start sm:self-center"
            :class="useMobileShell ? 'min-h-11' : undefined"
            @click="editor.allowNotifications()"
          >
            Allow notifications
          </AppButton>
        </div>
        <p v-if="isNative && editor.permissionMessage.value && editor.deliveryOptIn.value && !editor.permissionPending.value" role="status" class="text-xs text-muted">
          {{ editor.permissionMessage.value }}
        </p>
      </div>

      <!-- Save/conflict errors (post-load, not load errors) -->
      <div v-if="editor.error.value" class="flex items-center justify-between gap-3 rounded-lg border border-error/30 bg-error/10 p-3 text-xs text-error">
        <p role="alert">{{ editor.error.value }}</p>
        <AppButton v-if="editor.conflict.value" tone="secondary" size="xs" :disabled="disabled" @click="editor.reload()">
          Reload
        </AppButton>
      </div>
    </template>
  </section>
</template>
