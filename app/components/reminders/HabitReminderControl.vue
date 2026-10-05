<script setup lang="ts">
import type { useHabitReminderEditor } from '~/composables/useHabitReminderEditor'
import { orderWeekdayLabels } from '~~/lib/domain/weekStart'

const props = defineProps<{
  editor: ReturnType<typeof useHabitReminderEditor>; disabled?: boolean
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
      <h3 :id="headingId" class="min-w-0 flex-1 text-sm font-semibold text-highlighted">Reminder</h3>
      <USwitch
        v-model="editor.enabled.value"
        :disabled="disabled || editor.loading.value || !editor.ready.value"
        :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
        aria-label="Enable habit reminder"
        class="shrink-0"
      />
    </div>

    <!-- Time Row -->
    <div
      v-if="editor.ready.value && editor.enabled.value"
      class="flex items-center gap-2"
    >
      <label class="text-sm font-medium text-default">Time</label>
      <ReminderTimeInput
        v-model="editor.time.value"
        :disabled="disabled || editor.loading.value"
        :invalid="Boolean(editor.timeError.value)"
        aria-label="Habit reminder time"
      />
    </div>

    <template v-if="editor.loading.value && !editor.ready.value">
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
      <div v-if="editor.enabled.value" class="space-y-4">
        <p v-if="editor.timeError.value" role="alert" class="text-xs text-error">{{ editor.timeError.value }}</p>

        <!-- Days of Week (Matching OptionsModal RemindersSettingsCard button style) -->
        <fieldset :disabled="disabled" class="space-y-2">
          <legend class="sr-only">Reminder days</legend>
          <div class="flex flex-wrap items-center gap-2">
            <span class="shrink-0 text-sm font-medium text-default">Days</span>
            <div class="flex items-center gap-1 sm:gap-1.5 flex-nowrap">
              <button
                v-for="day in weekdayOrder"
                :key="day"
                type="button"
                class="rounded-lg text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                :class="[
                  useMobileShell ? 'size-8 shrink-0 text-[11px]' : 'size-9',
                  editor.daysOfWeek.value.includes(day)
                    ? 'border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] text-[color:var(--app-soft-primary-text)] shadow-xs font-bold'
                    : 'border border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-muted hover:text-default'
                ]"
                :aria-label="weekdays[day]"
                :aria-pressed="editor.daysOfWeek.value.includes(day)"
                @click="toggleDay(day)"
              >
                {{ weekdays[day].slice(0, useMobileShell ? 1 : 3) }}
              </button>
            </div>
          </div>
          <p v-if="editor.daysError.value" role="alert" class="text-xs text-error">{{ editor.daysError.value }}</p>
        </fieldset>

        <!-- Notification permission card -->
        <div
          v-if="isNative && (!editor.deliveryOptIn.value || editor.permissionPending.value)"
          class="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-lg border border-default/70 bg-default/40 p-3"
        >
          <div class="min-w-0 space-y-0.5">
            <p class="text-sm font-medium text-highlighted">Notification delivery</p>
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

        <!-- Mode Row at the bottom -->
        <div class="pt-0.5">
          <HabitReminderModeControl v-model="editor.habitReminderMode.value" :disabled="disabled" />
        </div>

        <ReminderMobileDeliveryNotice v-if="!isNative" :delivery-opt-in="editor.deliveryOptIn.value" />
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
