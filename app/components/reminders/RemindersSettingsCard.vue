<script setup lang="ts">
import type { HabitReminderMode, ReminderDestination, ReminderKind, ReminderSchedule } from '~~/lib/domain/reminders'
import { validateScheduleTime } from '~~/lib/domain/reminders'
import { detectBrowserTimeZone } from '~/utils/timeZone'
import { orderWeekdayLabels } from '~~/lib/domain/weekStart'

const reminders = useReminders()
const habitsApi = useHabitsApi()
const { useMobileShell } = useMobileShellRuntime()
const { weekStartsOn } = useUserPreferences()
const { content: dropdownContent } = useMobileFloatingContent({
  sideOffset: 6,
  mobile: useMobileShell
})
const toast = useToast()
const billingPaywall = useBillingPaywall()
const editorOpen = ref(false)
const editingSchedule = ref<ReminderSchedule | null>(null)
type EditableReminderKind = ReminderKind
const formKind = ref<EditableReminderKind>('checkin')
const formHabitId = ref<string | null>(null)
const formDestination = ref<ReminderDestination>('home')
const formTime = ref('20:30')
const formDays = ref<number[]>([0, 1, 2, 3, 4, 5, 6])
const formHabitReminderMode = ref<HabitReminderMode>('selected_days')
const formError = ref<string | null>(null)
const saving = ref(false)
const settingsSaving = ref(false)

const everyDay = [0, 1, 2, 3, 4, 5, 6]
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const
const weekdayOrder = computed(() => orderWeekdayLabels([0, 1, 2, 3, 4, 5, 6] as const, weekStartsOn.value))
const detectedTimezone = computed(() => {
  return detectBrowserTimeZone() ?? 'UTC'
})
const activeHabits = computed(() => habitsApi.items.value.filter(habit => !habit.archivedAt))
const nonHabitSchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind === 'checkin' || schedule.kind === 'resurfacing'))
const canAddMemories = computed(() => reminders.getCachedSchedules() !== null
  && !nonHabitSchedules.value.some(schedule => schedule.kind === 'resurfacing'))
const habitSchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind === 'habit'))
const availableHabits = computed(() => activeHabits.value.filter((habit) => {
  const occupied = reminders.schedules.value.find(schedule => schedule.kind === 'habit' && schedule.habitId === habit.id)
  return !occupied || occupied.id === editingSchedule.value?.id
}))

const formKindOptions = computed(() => {
  const options = [{ label: 'Daily check-in', value: 'checkin' }]
  if (canAddMemories.value || formKind.value === 'resurfacing') {
    options.push({ label: 'Memories', value: 'resurfacing' })
  }
  options.push({ label: 'Habit', value: 'habit' })
  return options
})

const habitSelectOptions = computed(() => [
  ...availableHabits.value.map(habit => ({ label: habit.title, value: habit.id }))
])

const formTimeValidation = computed(() => validateScheduleTime(formTime.value, formKind.value))
const immutableDays = computed(() => formKind.value === 'checkin' || formKind.value === 'resurfacing')
const canSave = computed(() => formTimeValidation.value.valid
  && formDays.value.length > 0
  && (formKind.value !== 'habit' || Boolean(formHabitId.value)))
const scheduleName = (schedule: ReminderSchedule) => {
  if (schedule.kind === 'resurfacing') return 'Memories'
  if (schedule.title) return schedule.title
  if (schedule.kind === 'checkin') return 'Daily check-in'
  if (schedule.kind === 'habit') {
    return activeHabits.value.find(habit => habit.id === schedule.habitId)?.title || 'Habit reminder'
  }
  return 'Reminder'
}

const formatTime12h = (timeStr: string): string => {
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr)) return timeStr
  const [hoursStr, minutesStr] = timeStr.split(':')
  const hours = Number(hoursStr)
  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 || 12
  return `${displayHours}:${minutesStr} ${period}`
}

const scheduleDetails = (schedule: ReminderSchedule): string[] => {
  const parts = [
    formatTime12h(schedule.time),
    schedule.daysOfWeek.length === 7
      ? 'Every day'
      : weekdayOrder.value.filter(day => schedule.daysOfWeek.includes(day)).map(day => weekdays[day].slice(0, 3)).join(', ')
  ]
  if (schedule.kind === 'habit' && schedule.habitReminderMode === 'when_due') {
    parts.push('Only when due')
  }
  return parts
}

onMounted(async () => {
  await Promise.allSettled([
    reminders.fetchSchedules(),
    habitsApi.refresh()
  ])
})

watch(formKind, (kind, previousKind) => {
  if (!editorOpen.value || editingSchedule.value || kind === previousKind) return
  formHabitId.value = null
  formHabitReminderMode.value = 'selected_days'
  if (kind === 'resurfacing') {
    formTime.value = '09:00'
    formDays.value = [...everyDay]
    formDestination.value = 'home'
  } else if (kind === 'habit') {
    formTime.value = '20:30'
    formDays.value = [...everyDay]
    formDestination.value = 'habits'
  } else {
    formTime.value = '20:30'
    formDays.value = [...everyDay]
    formDestination.value = 'home'
  }
})

async function openCreate(kind: EditableReminderKind = 'checkin') {
  if (kind !== 'resurfacing' && kind !== 'habit' && !await billingPaywall.admit({
    resource: 'reminder_schedules',
    action: 'reminder_account',
    onUnlocked: () => openCreate(kind)
  })) return
  editingSchedule.value = null
  formKind.value = kind
  formHabitId.value = null
  formHabitReminderMode.value = 'selected_days'
  formDestination.value = kind === 'habit' ? 'habits' : 'home'
  formTime.value = kind === 'resurfacing' ? '09:00' : '20:30'
  formDays.value = [...everyDay]
  formError.value = null
  editorOpen.value = true
}

function openEdit(schedule: ReminderSchedule) {
  editingSchedule.value = schedule
  formKind.value = schedule.kind
  formHabitId.value = schedule.habitId ?? null
  formDestination.value = schedule.destination
  formTime.value = schedule.time
  formDays.value = [...schedule.daysOfWeek]
  formHabitReminderMode.value = schedule.habitReminderMode ?? 'selected_days'
  formError.value = null
  editorOpen.value = true
}

function toggleDay(day: number) {
  if (immutableDays.value) return
  if (formDays.value.includes(day)) {
    if (formDays.value.length > 1) formDays.value = formDays.value.filter(value => value !== day)
  } else {
    formDays.value = [...formDays.value, day].sort()
  }
}

async function saveSchedule() {
  formError.value = null
  if (!canSave.value) {
    formError.value = formTimeValidation.value.error || 'Complete the required fields.'
    return
  }
  saving.value = true
  try {
    if (editingSchedule.value) {
      await reminders.updateSchedule(editingSchedule.value.id, {
        destination: formDestination.value,
        time: formTime.value,
        daysOfWeek: formDays.value,
        ...(formKind.value === 'habit' ? { habitReminderMode: formHabitReminderMode.value } : {}),
        timezone: reminders.settings.value?.timezone || detectedTimezone.value
      }, editingSchedule.value.revision)
    } else {
      await reminders.createSchedule({
        kind: formKind.value,
        habitId: formHabitId.value,
        destination: formDestination.value,
        time: formTime.value,
        daysOfWeek: formDays.value,
        ...(formKind.value === 'habit' ? { habitReminderMode: formHabitReminderMode.value } : {}),
        timezone: reminders.settings.value?.timezone || detectedTimezone.value,
        enabled: true
      })
    }
    editorOpen.value = false
  } catch (error: any) {
    const problem = billingPaywall.handleMutationError(error, {
      action: formKind.value === 'habit' ? 'reminder_habit' : 'reminder_account',
      onUnlocked: saveSchedule
    })
    formError.value = problem?.message
      ?? error?.data?.statusMessage
      ?? error?.data?.message
      ?? error?.message
      ?? 'Could not save this reminder.'
  } finally {
    saving.value = false
  }
}

async function toggleSchedule(schedule: ReminderSchedule) {
  try {
    await reminders.updateSchedule(schedule.id, { enabled: !schedule.enabled })
  } catch (error: any) {
    const problem = billingPaywall.handleMutationError(error, {
      action: schedule.kind === 'habit' ? 'reminder_habit' : 'reminder_account',
      onUnlocked: () => toggleSchedule(schedule)
    })
    if (problem?.code !== 'quota_exceeded') toast.add({
      title: 'Could not update reminder',
      description: problem?.message ?? error?.data?.statusMessage ?? error?.message,
      color: 'error'
    })
  }
}

async function removeSchedule(schedule: ReminderSchedule) {
  try {
    await reminders.deleteSchedule(schedule.id)
  } catch (error: any) {
    toast.add({ title: 'Could not delete reminder', description: error?.data?.statusMessage || error?.message, color: 'error' })
  }
}

async function setPhotoPreviewsEnabled(enabled: boolean) {
  settingsSaving.value = true
  try {
    await reminders.updateSettings({ photoPreviewsEnabled: enabled })
  } catch (error: any) {
    toast.add({ title: 'Could not update media previews', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}
</script>

<template>
  <div>
    <!-- Mobile Shell Layout -->
    <div v-if="useMobileShell" class="flex flex-col gap-[22px]">
      <slot name="device" />
      <MobileRowGroup label="Preferences">
        <MobileSettingsControlRow
          title="Media previews"
          description="Memory notifications only. Photos and video thumbnails may appear on your lock screen."
        >
          <USwitch
            :model-value="reminders.settings.value?.photoPreviewsEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Show photos and video thumbnails in memory notifications"
            @update:model-value="setPhotoPreviewsEnabled"
          />
        </MobileSettingsControlRow>
      </MobileRowGroup>

      <!-- Mobile Schedules List -->
      <section class="space-y-1.5">
        <p class="mobile-section-label">Schedules</p>

        <!-- Non-habit schedules -->
        <div v-if="nonHabitSchedules.length" class="mobile-group">
          <div
            v-for="schedule in nonHabitSchedules"
            :key="schedule.id"
            class="flex items-center gap-2.5 border-b border-[var(--mobile-ledger-divider)] px-3.5 py-3 last:border-b-0"
          >
            <USwitch
              :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
              size="sm"
              :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
              :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`"
              class="shrink-0"
              @update:model-value="toggleSchedule(schedule)"
            />
            <div class="min-w-0 flex-1 text-left">
              <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="min-w-0 break-words text-sm font-semibold text-[var(--mobile-ledger-heading)]">{{ scheduleName(schedule) }}</span>
                <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
              </div>
                <p class="mt-0.5 text-xs text-[var(--mobile-ledger-muted)]">
                  <template v-for="(segment, idx) in scheduleDetails(schedule)" :key="idx">
                    <span v-if="idx" aria-hidden="true" class="px-2 text-[var(--mobile-ledger-muted)] select-none">·</span>
                    <span>{{ segment }}</span>
                  </template>
                </p>
            </div>
            <div class="flex shrink-0 items-center gap-0.5 self-center">
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                square
                icon="i-lucide-square-pen"
                class="shrink-0"
                :aria-label="`Edit ${scheduleName(schedule)}`"
                @click="openEdit(schedule)"
              />
              <UButton
                color="error"
                variant="ghost"
                size="sm"
                square
                icon="i-lucide-trash-2"
                class="shrink-0"
                :aria-label="`Delete ${scheduleName(schedule)}`"
                @click="removeSchedule(schedule)"
              />
            </div>
          </div>
        </div>

        <!-- Divider between non-habit and habit reminders -->
        <div
          v-if="nonHabitSchedules.length && habitSchedules.length"
          class="border-t border-[var(--mobile-ledger-divider)] !my-2.5"
        />

        <!-- Habit schedules -->
        <div v-if="habitSchedules.length" class="mobile-group">
          <div
            v-for="schedule in habitSchedules"
            :key="schedule.id"
            class="flex items-center gap-2.5 border-b border-[var(--mobile-ledger-divider)] px-3.5 py-3 last:border-b-0"
          >
            <USwitch
              :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
              size="sm"
              :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
              :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`"
              class="shrink-0"
              @update:model-value="toggleSchedule(schedule)"
            />
            <div class="min-w-0 flex-1 text-left">
              <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5">
                <span class="min-w-0 break-words text-sm font-semibold text-[var(--mobile-ledger-heading)]">{{ scheduleName(schedule) }}</span>
                <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
              </div>
              <p class="mt-0.5 text-xs text-[var(--mobile-ledger-muted)]">
                <template v-for="(segment, idx) in scheduleDetails(schedule)" :key="idx">
                  <span v-if="idx" aria-hidden="true" class="px-2 text-[var(--mobile-ledger-muted)] select-none">·</span>
                  <span>{{ segment }}</span>
                </template>
              </p>
            </div>
            <div class="flex shrink-0 items-center gap-0.5 self-center">
              <UButton
                color="neutral"
                variant="ghost"
                size="sm"
                square
                icon="i-lucide-square-pen"
                class="shrink-0"
                :aria-label="`Edit ${scheduleName(schedule)}`"
                @click="openEdit(schedule)"
              />
              <UButton
                color="error"
                variant="ghost"
                size="sm"
                square
                icon="i-lucide-trash-2"
                class="shrink-0"
                :aria-label="`Delete ${scheduleName(schedule)}`"
                @click="removeSchedule(schedule)"
              />
            </div>
          </div>
        </div>

        <div v-else-if="!reminders.isLoading.value && !nonHabitSchedules.length" class="mobile-group p-4 text-center text-xs text-[var(--mobile-ledger-muted)]">
          No notification schedules configured yet.
        </div>

        <div class="!mt-3 flex flex-col gap-2">
          <UButton
            v-if="!reminders.isLoading.value && canAddMemories"
            color="neutral"
            variant="outline"
            size="sm"
            block
            class="min-h-11 justify-center rounded-full text-xs font-semibold"
            @click="openCreate('resurfacing')"
          >
            Add Memories
          </UButton>
          <UButton
            color="primary"
            variant="solid"
            size="sm"
            block
            class="min-h-11 justify-center rounded-full text-xs font-semibold"
            @click="openCreate()"
          >
            Add reminder
          </UButton>
        </div>
      </section>
    </div>

    <!-- Web Desktop Layout -->
    <div v-else>
      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5">
          <label class="text-sm font-medium text-highlighted">Media previews</label>
          <UTooltip text="Memory notifications only. Photos and video thumbnails may appear on your lock screen." :content="{ side: 'top' }">
            <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default cursor-pointer" />
          </UTooltip>
        </div>
        <div>
          <USwitch
            :model-value="reminders.settings.value?.photoPreviewsEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Show photos and video thumbnails in memory notifications"
            @update:model-value="setPhotoPreviewsEnabled"
          />
        </div>
      </div>

      <!-- Schedules List -->
      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5 pt-2">
          <label class="text-sm font-medium text-highlighted">Schedules</label>
        </div>

        <div class="space-y-3">
          <div v-if="nonHabitSchedules.length || habitSchedules.length" class="space-y-2">
            <!-- Non-habit schedules on top -->
            <div
              v-for="schedule in nonHabitSchedules"
              :key="schedule.id"
              class="overflow-hidden rounded-lg border border-default/70 bg-default/40"
            >
              <div class="flex min-h-12 items-center gap-2 px-3 py-2">
                <USwitch
                  :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
                  size="sm"
                  :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                  :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`"
                  @update:model-value="toggleSchedule(schedule)"
                />
                <div class="min-w-0 flex-1 pl-2 text-left">
                  <div class="flex items-center gap-2">
                    <span class="truncate text-sm font-medium text-highlighted">{{ scheduleName(schedule) }}</span>
                    <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
                  </div>
                  <p class="text-xs text-muted">
                    <template v-for="(segment, idx) in scheduleDetails(schedule)" :key="idx">
                      <span v-if="idx" aria-hidden="true" class="px-2 text-muted select-none">·</span>
                      <span>{{ segment }}</span>
                    </template>
                  </p>
                </div>
                <AppButton tone="secondary" size="xs" @click="openEdit(schedule)">
                  Edit
                </AppButton>
                <AppButton tone="danger" size="xs" @click="removeSchedule(schedule)">
                  Delete
                </AppButton>
              </div>
            </div>

            <!-- Divider between non-habit and habit reminders -->
            <div
              v-if="nonHabitSchedules.length && habitSchedules.length"
              class="border-t border-default/60 !my-3"
            />

            <!-- Habit schedules -->
            <div
              v-for="schedule in habitSchedules"
              :key="schedule.id"
              class="overflow-hidden rounded-lg border border-default/70 bg-default/40"
            >
              <div class="flex min-h-12 items-center gap-2 px-3 py-2">
                <USwitch
                  :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
                  size="sm"
                  :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                  :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`"
                  @update:model-value="toggleSchedule(schedule)"
                />
                <div class="min-w-0 flex-1 pl-2 text-left">
                  <div class="flex items-center gap-2">
                    <span class="truncate text-sm font-medium text-highlighted">{{ scheduleName(schedule) }}</span>
                    <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
                  </div>
                  <p class="text-xs text-muted">
                    <template v-for="(segment, idx) in scheduleDetails(schedule)" :key="idx">
                      <span v-if="idx" aria-hidden="true" class="px-2 text-muted select-none">·</span>
                      <span>{{ segment }}</span>
                    </template>
                  </p>
                </div>
                <AppButton tone="secondary" size="xs" @click="openEdit(schedule)">
                  Edit
                </AppButton>
                <AppButton tone="danger" size="xs" @click="removeSchedule(schedule)">
                  Delete
                </AppButton>
              </div>
            </div>
          </div>

          <div v-else-if="!reminders.isLoading.value" class="text-sm text-muted py-1">
            No notification schedules configured yet.
          </div>

          <div class="flex flex-wrap items-center justify-end gap-2 pt-1">
            <AppButton
              v-if="!reminders.isLoading.value && canAddMemories"
              tone="secondary"
              size="sm"
              @click="openCreate('resurfacing')"
            >
              Add Memories
            </AppButton>
            <AppButton
              size="sm"
              @click="openCreate()"
            >
              Add reminder
            </AppButton>
          </div>
        </div>
      </div>
    </div>

    <!-- Reminder Edit / Create Modal -->
    <UModal
      v-model:open="editorOpen"
      :title="editingSchedule ? 'Edit reminder' : 'New reminder'"
      description="Configure reminder kind, time, and days of the week."
      :ui="{
        content: 'w-[calc(100vw-2rem)] max-w-md border-0 ring-0 shadow-2xl rounded-xl bg-[color:var(--habit-modal-flat-bg)] overflow-hidden',
        header: 'p-0',
        body: 'p-0',
        footer: 'p-0'
      }"
    >
      <template #content>
        <div class="flex flex-col">
          <header class="relative flex h-16 items-center justify-center border-b border-default/70 bg-default/95 px-4 sm:px-5">
            <h2 class="truncate text-center font-display text-lg font-semibold text-highlighted sm:text-xl">
              {{ editingSchedule ? 'Edit Reminder' : 'New Reminder' }}
            </h2>
            <div class="absolute right-4 top-1/2 -translate-y-1/2 sm:right-5">
              <UButton
                :class="useMobileShell ? 'mobile-icon-button mobile-icon-button--close' : 'web-close-x'"
                color="error"
                :variant="useMobileShell ? 'soft' : 'ghost'"
                square
                icon="i-lucide-x"
                aria-label="Close"
                @click="editorOpen = false"
              />
            </div>
          </header>

          <div class="space-y-4 p-5">
            <!-- Type Selector -->
            <div class="flex items-center gap-2">
              <label for="reminder-kind" class="shrink-0 text-sm font-medium text-default">Type</label>
              <USelect
                id="reminder-kind"
                v-model="formKind"
                :items="formKindOptions"
                value-key="value"
                label-key="label"
                :disabled="Boolean(editingSchedule)"
                :content="dropdownContent"
                class="w-auto min-w-40 flex-1 sm:flex-initial"
                aria-label="Reminder type"
              />
            </div>

            <!-- Habit Selector (when kind is habit) -->
            <div v-if="formKind === 'habit'" class="flex items-center gap-2">
              <label for="reminder-habit" class="shrink-0 text-sm font-medium text-default">Habit</label>
              <USelect
                id="reminder-habit"
                v-model="formHabitId"
                :items="habitSelectOptions"
                value-key="value"
                label-key="label"
                placeholder="Choose a habit"
                :disabled="Boolean(editingSchedule)"
                :content="dropdownContent"
                class="w-auto min-w-48 flex-1 sm:flex-initial"
                aria-label="Habit"
              />
            </div>

            <!-- Time Row -->
            <div class="flex items-center gap-2">
              <label class="shrink-0 text-sm font-medium text-default">Time</label>
              <ReminderTimeInput
                v-model="formTime"
                :disabled="saving"
                :invalid="!formTimeValidation.valid"
                aria-label="Reminder time"
              />
            </div>

            <!-- Days Selection -->
            <fieldset :disabled="saving || immutableDays" class="space-y-2">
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
                      formDays.includes(day)
                        ? 'border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] text-[color:var(--app-soft-primary-text)] shadow-xs font-bold'
                        : 'border border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-muted hover:text-default',
                      immutableDays ? 'cursor-default opacity-85' : undefined
                    ]"
                    :disabled="immutableDays"
                    :aria-label="weekdays[day]"
                    :aria-pressed="formDays.includes(day)"
                    @click="toggleDay(day)"
                  >
                    {{ weekdays[day].slice(0, useMobileShell ? 1 : 3) }}
                  </button>
                </div>
              </div>
              <p v-if="immutableDays" class="text-xs text-muted">This reminder runs every day.</p>
            </fieldset>

            <p v-if="formTimeValidation.error" role="alert" class="text-xs text-warning">{{ formTimeValidation.error }}</p>

            <!-- Mode Row at the bottom -->
            <div v-if="formKind === 'habit'">
              <HabitReminderModeControl v-model="formHabitReminderMode" :disabled="saving" />
            </div>

            <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
          </div>

          <div class="flex items-center justify-end gap-2 border-t border-default/70 px-5 py-3.5">
            <AppButton tone="secondary" size="sm" @click="editorOpen = false">Cancel</AppButton>
            <AppButton size="sm" :loading="saving" :disabled="!canSave" @click="saveSchedule">Save reminder</AppButton>
          </div>
        </div>
      </template>
    </UModal>

  </div>
</template>
