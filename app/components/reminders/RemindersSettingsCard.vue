<script setup lang="ts">
import type { HabitReminderMode, ReminderDestination, ReminderKind, ReminderSchedule } from '~~/lib/domain/reminders'
import { validateScheduleTime } from '~~/lib/domain/reminders'
import { detectBrowserTimeZone } from '~/utils/timeZone'
import { orderWeekdayLabels } from '~~/lib/domain/weekStart'

const reminders = useReminders()
const billing = useBilling()
const habitsApi = useHabitsApi()
const native = useNativeCapabilities()
const { isNative, useMobileShell } = useMobileShellRuntime()
const { weekStartsOn } = useUserPreferences()
const toast = useToast()
const billingPaywall = useBillingPaywall()
const editorOpen = ref(false)
const editingSchedule = ref<ReminderSchedule | null>(null)
const formKind = ref<ReminderKind>('checkin')
const formHabitId = ref<string | null>(null)
const formDestination = ref<ReminderDestination>('home')
const formTime = ref('20:30')
const formDays = ref<number[]>([0, 1, 2, 3, 4, 5, 6])
const formHabitReminderMode = ref<HabitReminderMode>('selected_days')
const formTitle = ref('')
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
const nonHabitSchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind !== 'habit'))
const habitSchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind === 'habit'))
const availableHabits = computed(() => activeHabits.value.filter((habit) => {
  const occupied = reminders.schedules.value.find(schedule => schedule.kind === 'habit' && schedule.habitId === habit.id)
  return !occupied || occupied.id === editingSchedule.value?.id
}))
const formTimeValidation = computed(() => validateScheduleTime(formTime.value, formKind.value))
const immutableDays = computed(() => formKind.value === 'checkin' || formKind.value === 'resurfacing')
const canSave = computed(() => formTimeValidation.value.valid
  && formDays.value.length > 0
  && (formKind.value !== 'custom' || Boolean(formTitle.value.trim()))
  && (formKind.value !== 'habit' || Boolean(formHabitId.value)))
const scheduleName = (schedule: ReminderSchedule) => {
  if (schedule.title) return schedule.title
  if (schedule.kind === 'checkin') return 'Daily check-in'
  if (schedule.kind === 'resurfacing') return 'Memories and anniversaries'
  if (schedule.kind === 'habit') {
    return activeHabits.value.find(habit => habit.id === schedule.habitId)?.title || 'Habit reminder'
  }
  return 'Custom reminder'
}

const daysLabel = (schedule: ReminderSchedule) => {
  const days = schedule.daysOfWeek.length === 7 ? 'Every day'
    : weekdayOrder.value.filter(day => schedule.daysOfWeek.includes(day)).map(day => weekdays[day].slice(0, 3)).join(', ')
  return `${days}${schedule.kind === 'habit' && schedule.habitReminderMode === 'when_due' ? ' · Only when due' : ''}`
}

const scheduleDetails = (schedule: ReminderSchedule): string[] => {
  const parts = [
    schedule.time,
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
    habitsApi.refresh(),
    billing.fetchStatus()
  ])
})

watch(formKind, async (kind, previousKind) => {
  if (!editorOpen.value || editingSchedule.value || kind === previousKind) return
  if (kind === 'custom') {
    const allowed = await billingPaywall.admit({
      resource: 'reminder_schedules',
      action: 'advanced_reminder',
      requiresPro: true,
      onUnlocked: () => { formKind.value = kind },
      onFree: () => { formKind.value = 'checkin' }
    })
    if (!allowed) { if (formKind.value === kind) formKind.value = previousKind; return }
    if (formKind.value !== kind) return
  }
  formHabitId.value = null
  formTitle.value = ''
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

async function openCreate(kind: ReminderKind = 'checkin') {
  if (kind !== 'resurfacing' && kind !== 'habit' && !await billingPaywall.admit({
    resource: 'reminder_schedules',
    action: kind === 'custom' ? 'advanced_reminder' : 'reminder_account',
    requiresPro: kind === 'custom',
    onUnlocked: () => openCreate(kind),
    onFree: kind === 'checkin' ? undefined : () => openCreate('checkin')
  })) return
  editingSchedule.value = null
  formKind.value = kind
  formHabitId.value = null
  formHabitReminderMode.value = 'selected_days'
  formDestination.value = kind === 'habit' ? 'habits' : 'home'
  formTime.value = kind === 'resurfacing' ? '09:00' : '20:30'
  formDays.value = [...everyDay]
  formTitle.value = ''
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
  formTitle.value = schedule.title ?? ''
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
        title: formTitle.value.trim() || null,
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
        title: formTitle.value.trim() || null,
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
      action: formKind.value === 'habit' ? 'reminder_habit'
        : ['custom'].includes(formKind.value) ? 'advanced_reminder' : 'reminder_account',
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
  if (!schedule.enabled && schedule.kind === 'custom'
    && !await billingPaywall.admit({
      resource: 'reminder_schedules',
      action: 'advanced_reminder',
      requestedDelta: 0,
      requiresPro: true
    })) return
  try {
    await reminders.updateSchedule(schedule.id, { enabled: !schedule.enabled })
  } catch (error: any) {
    const problem = billingPaywall.handleMutationError(error, {
      action: schedule.kind === 'habit' ? 'reminder_habit'
        : ['custom'].includes(schedule.kind) ? 'advanced_reminder' : 'reminder_account',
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

async function setDeliveryOptIn(enabled: boolean) {
  settingsSaving.value = true
  try {
    if (enabled && native.isNative()) {
      const registration = await native.requestAndRegisterPushDevice()
      if (!registration.ok) {
        const message = registration.reason === 'permission-denied'
          ? 'Notifications are disabled for All My Days. Allow them in system settings, then try again.'
          : registration.message || 'This device could not register for notifications.'
        toast.add({ title: 'Notifications are not enabled', description: message, color: 'warning' })
        return
      }
    }
    await reminders.updateSettings({ deliveryOptIn: enabled })
  } catch (error: any) {
    toast.add({ title: 'Could not update delivery', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}

async function setReactivationEnabled(enabled: boolean) {
  settingsSaving.value = true
  try {
    await reminders.updateSettings({ reactivationEnabled: enabled })
  } catch (error: any) {
    toast.add({ title: 'Could not update return reminders', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}

async function setPhotoPreviewsEnabled(enabled: boolean) {
  settingsSaving.value = true
  try {
    await reminders.updateSettings({ photoPreviewsEnabled: enabled })
  } catch (error: any) {
    toast.add({ title: 'Could not update photo previews', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}
</script>

<template>
  <div>
    <!-- Mobile Shell Layout -->
    <div v-if="useMobileShell" class="flex flex-col gap-[22px]">
      <MobileRowGroup label="Preferences">
        <MobileSettingsControlRow
          title="Delivery"
          description="Schedules sync across devices. Push notifications are received on mobile apps with notification permission. Quiet hours (22:00–08:00) apply to app-initiated notifications, not habit or custom reminders."
        >
          <USwitch
            :model-value="reminders.settings.value?.deliveryOptIn ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Allow scheduled reminder delivery"
            @update:model-value="setDeliveryOptIn"
          />
        </MobileSettingsControlRow>

        <MobileSettingsControlRow
          title="Return reminders"
          description="Occasional invitations on days 1, 3, 5, 7, 14 and 30 after your last visit, then they stop. Daily check-ins replace these when enabled."
        >
          <USwitch
            :model-value="reminders.settings.value?.reactivationEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Allow return reminders"
            @update:model-value="setReactivationEnabled"
          />
        </MobileSettingsControlRow>

        <MobileSettingsControlRow
          title="Photo previews"
          description="Memory notifications only. Photos may appear on your lock screen."
        >
          <USwitch
            :model-value="reminders.settings.value?.photoPreviewsEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Show photo previews in memory notifications"
            @update:model-value="setPhotoPreviewsEnabled"
          />
        </MobileSettingsControlRow>
      </MobileRowGroup>

      <!-- Optional Device Slot (for native mobile push setup) -->
      <slot v-if="$slots.device" name="device" />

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

        <div class="!mt-3 grid grid-cols-2 gap-2">
          <UButton
            color="neutral"
            variant="outline"
            size="sm"
            block
            class="min-h-11 justify-center rounded-full text-xs font-semibold"
            @click="openCreate('custom')"
          >
            Add custom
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
      <!-- Allow Delivery -->
      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5">
          <label class="text-sm font-medium text-highlighted">Delivery</label>
          <UTooltip :content="{ side: 'top' }" :ui="{ content: 'h-auto min-w-0 max-w-[calc(100vw-2rem)] sm:max-w-72' }">
            <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default cursor-pointer" />
            <template #content>
              <span class="block max-w-full whitespace-normal break-words [overflow-wrap:anywhere]">
                Schedules sync across devices. Push notifications are received on mobile apps with notification permission. Quiet hours (22:00–08:00) apply to app-initiated notifications, not habit or custom reminders.
              </span>
            </template>
          </UTooltip>
        </div>
        <div>
          <USwitch
            :model-value="reminders.settings.value?.deliveryOptIn ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Allow scheduled reminder delivery"
            @update:model-value="setDeliveryOptIn"
          />
        </div>
      </div>

      <!-- Occasional Break Reminders -->
      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5">
          <label class="text-sm font-medium text-highlighted">Return reminders</label>
          <UTooltip :content="{ side: 'top' }" :ui="{ content: 'h-auto min-w-0 max-w-[calc(100vw-2rem)] sm:max-w-72' }">
            <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default cursor-pointer" />
            <template #content>
              <span class="block whitespace-normal break-words">Occasional invitations on days 1, 3, 5, 7, 14 and 30 after your last visit, then they stop. Daily check-ins replace these when enabled.</span>
            </template>
          </UTooltip>
        </div>
        <div>
          <USwitch
            :model-value="reminders.settings.value?.reactivationEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Allow return reminders"
            @update:model-value="setReactivationEnabled"
          />
        </div>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-center gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5">
          <label class="text-sm font-medium text-highlighted">Photo previews</label>
          <UTooltip text="Memory notifications only. Photos may appear on your lock screen." :content="{ side: 'top' }">
            <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default cursor-pointer" />
          </UTooltip>
        </div>
        <div>
          <USwitch
            :model-value="reminders.settings.value?.photoPreviewsEnabled ?? false"
            :disabled="settingsSaving || !reminders.settings.value"
            :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
            aria-label="Show photo previews in memory notifications"
            @update:model-value="setPhotoPreviewsEnabled"
          />
        </div>
      </div>

      <!-- Optional Device Slot (for native mobile push setup) -->
      <div v-if="$slots.device" class="py-4.5 border-b border-default/40">
        <slot name="device" />
      </div>

      <!-- Schedules List -->
      <div class="grid grid-cols-1 sm:grid-cols-[145px_minmax(0,1fr)] items-start gap-2 sm:gap-4 py-4.5 border-b border-default/40">
        <div class="flex items-center gap-1.5 pt-2">
          <label class="text-sm font-medium text-highlighted">Schedules</label>
        </div>

        <div class="space-y-3">
          <div v-if="reminders.schedules.value.length" class="space-y-2">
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
              tone="secondary"
              size="sm"
              @click="openCreate('custom')"
            >
              Add custom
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
          <header class="flex shrink-0 items-center justify-between gap-4 border-b border-default px-5 py-4 sm:px-6 sm:py-5">
            <div class="min-w-0">
              <h2 class="text-xl font-semibold text-highlighted text-balance">
              {{ editingSchedule ? 'Edit Reminder' : 'New Reminder' }}
              </h2>
              <p class="mt-1 text-sm leading-6 text-muted">Choose when and where this reminder appears.</p>
            </div>
            <div class="shrink-0">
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

          <main class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 sm:px-6 sm:py-6">
            <div class="mx-auto max-w-2xl space-y-4">
              <section class="space-y-4 rounded-md bg-elevated p-5 ring-1 ring-default">
                <div class="grid gap-4 sm:grid-cols-2">
                  <div class="space-y-2">
                    <label for="reminder-kind" class="text-sm font-semibold text-highlighted">Type</label>
                    <select
                      id="reminder-kind"
                      v-model="formKind"
                      :disabled="Boolean(editingSchedule)"
                      class="min-h-10 w-full rounded-lg border-0 bg-[color:var(--mobile-ledger-field,#1f1f23)] px-3 text-sm text-highlighted focus:ring-2 focus:ring-primary"
                    >
                      <option value="checkin">Daily check-in</option>
                      <option value="resurfacing">Meaningful memory</option>
                      <option value="habit">Habit</option>
                      <optgroup label="Pro only">
                        <option value="custom">Custom</option>
                      </optgroup>
                    </select>
                  </div>

                  <div v-if="formKind === 'habit'" class="space-y-2">
                    <label for="reminder-habit" class="text-sm font-semibold text-highlighted">Habit</label>
                    <select
                      id="reminder-habit"
                      v-model="formHabitId"
                      :disabled="Boolean(editingSchedule)"
                      class="min-h-10 w-full rounded-lg border-0 bg-[color:var(--mobile-ledger-field,#1f1f23)] px-3 text-sm text-highlighted focus:ring-2 focus:ring-primary"
                    >
                      <option :value="null" disabled>Choose a habit</option>
                      <option v-for="habit in availableHabits" :key="habit.id" :value="habit.id">{{ habit.title }}</option>
                    </select>
                  </div>
                </div>
                <p v-if="!billing.isPro.value && !editingSchedule" class="text-xs leading-relaxed text-muted">Custom reminders require Pro. Every active habit can have one reminder.</p>

                <template v-if="formKind === 'custom'">
                  <div class="grid gap-4 border-t border-default/60 pt-4 sm:grid-cols-2">
                    <div class="space-y-2">
                      <label for="reminder-label" class="text-sm font-semibold text-highlighted">Label</label>
                      <UInput id="reminder-label" v-model="formTitle" maxlength="60" placeholder="A short private label" />
                      <p class="text-xs leading-relaxed text-muted">The label is never included in lock-screen notification copy.</p>
                    </div>
                    <div class="space-y-2">
                      <label for="reminder-destination" class="text-sm font-semibold text-highlighted">Open</label>
                      <select
                        id="reminder-destination"
                        v-model="formDestination"
                        class="min-h-10 w-full rounded-lg border-0 bg-[color:var(--mobile-ledger-field,#1f1f23)] px-3 text-sm text-highlighted focus:ring-2 focus:ring-primary"
                      >
                        <option value="home">Today</option>
                        <option value="journal">Journal</option>
                        <option value="habits">Habits</option>
                        <option value="story">My Story</option>
                      </select>
                    </div>
                  </div>
                </template>
              </section>

              <section class="space-y-4 rounded-md bg-elevated p-5 ring-1 ring-default">
                <fieldset :disabled="saving" class="space-y-3">
                  <legend class="text-sm font-semibold text-highlighted">Schedule</legend>
                  <div class="flex flex-wrap items-center justify-between gap-3">
                    <span class="text-xs text-muted">Local time</span>
                    <ReminderTimeInput v-model="formTime" :disabled="saving" :invalid="!formTimeValidation.valid" />
                  </div>
                  <div class="flex flex-wrap gap-1.5">
                    <button
                      v-for="day in weekdayOrder"
                      :key="day"
                      type="button"
                      class="size-9 rounded-lg text-xs font-semibold transition-colors"
                      :class="formDays.includes(day)
                        ? 'border border-[color:var(--app-soft-primary-border)] bg-[color:var(--app-soft-primary-bg)] text-[color:var(--app-soft-primary-text)]'
                        : 'border border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-muted hover:text-default'"
                      :disabled="immutableDays"
                      :aria-label="weekdays[day]"
                      :aria-pressed="formDays.includes(day)"
                      @click="toggleDay(day)"
                    >
                      {{ weekdays[day].slice(0, useMobileShell ? 1 : 3) }}
                    </button>
                  </div>
                  <p v-if="immutableDays" class="text-xs leading-relaxed text-muted">This reminder runs every day.</p>
                </fieldset>

                <p v-if="formTimeValidation.error" role="alert" class="text-xs text-warning">{{ formTimeValidation.error }}</p>
                <div v-if="formKind === 'habit'" class="border-t border-default/60 pt-4">
                  <HabitReminderModeControl v-model="formHabitReminderMode" :disabled="saving" />
                </div>
              </section>

              <UAlert v-if="formError" color="error" variant="soft" :title="formError" />
            </div>
          </main>

          <footer class="flex shrink-0 items-center justify-end gap-2 border-t border-default px-5 py-3.5 sm:px-6">
            <AppButton tone="secondary" size="sm" @click="editorOpen = false">Cancel</AppButton>
            <AppButton size="sm" :loading="saving" :disabled="!canSave" @click="saveSchedule">Save reminder</AppButton>
          </footer>
        </div>
      </template>
    </UModal>

  </div>
</template>
