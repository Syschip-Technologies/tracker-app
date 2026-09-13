<script setup lang="ts">
import type { ReminderDestination, ReminderKind, ReminderSchedule } from '~~/lib/domain/reminders'
import { isTimeInQuietHours } from '~~/lib/domain/reminders'
import { billingMutationProblem } from '~~/lib/domain/billingErrors'
import PaywallModal from '~/components/billing/PaywallModal.vue'

const reminders = useReminders()
const billing = useBilling()
const habitsApi = useHabitsApi()
const native = useNativeCapabilities()
const toast = useToast()

const paywallOpen = ref(false)
const editorOpen = ref(false)
const editingSchedule = ref<ReminderSchedule | null>(null)
const formKind = ref<ReminderKind>('checkin')
const formHabitId = ref<string | null>(null)
const formDestination = ref<ReminderDestination>('home')
const formTime = ref('20:30')
const formDays = ref<number[]>([0, 1, 2, 3, 4, 5, 6])
const formTitle = ref('')
const formError = ref<string | null>(null)
const saving = ref(false)
const settingsSaving = ref(false)

const everyDay = [0, 1, 2, 3, 4, 5, 6]
const weekdayLabels = ['S', 'M', 'T', 'W', 'T', 'F', 'S']
const detectedTimezone = computed(() => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
})
const timezoneDiffers = computed(() => Boolean(
  reminders.settings.value
  && reminders.settings.value.timezone !== detectedTimezone.value
))
const activeHabits = computed(() => habitsApi.items.value.filter(habit => !habit.archivedAt))
const availableHabits = computed(() => activeHabits.value.filter((habit) => {
  const occupied = reminders.schedules.value.find(schedule => schedule.kind === 'habit' && schedule.habitId === habit.id)
  return !occupied || occupied.id === editingSchedule.value?.id
}))
const isFormTimeQuiet = computed(() => isTimeInQuietHours(formTime.value))
const immutableDays = computed(() => formKind.value === 'checkin' || formKind.value === 'resurfacing')
const canSave = computed(() => !isFormTimeQuiet.value
  && formDays.value.length > 0
  && (formKind.value !== 'custom' || Boolean(formTitle.value.trim()))
  && (formKind.value !== 'habit' || Boolean(formHabitId.value)))
const categorySchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind !== 'custom'))
const customSchedules = computed(() => reminders.schedules.value.filter(schedule => schedule.kind === 'custom'))

const scheduleName = (schedule: ReminderSchedule) => {
  if (schedule.title) return schedule.title
  if (schedule.kind === 'checkin') return 'Daily check-in'
  if (schedule.kind === 'weekly_reflection') return 'Weekly Review'
  if (schedule.kind === 'resurfacing') return 'Memories and anniversaries'
  if (schedule.kind === 'habit') {
    return activeHabits.value.find(habit => habit.id === schedule.habitId)?.title || 'Habit reminder'
  }
  return 'Custom reminder'
}

const daysLabel = (schedule: ReminderSchedule) => schedule.daysOfWeek.length === 7
  ? 'Every day'
  : schedule.daysOfWeek.map(day => ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][day]).join(', ')

onMounted(async () => {
  await Promise.allSettled([
    reminders.fetchSchedules(),
    habitsApi.refresh(),
    billing.fetchStatus()
  ])
})

watch(formKind, (kind, previousKind) => {
  if (!editorOpen.value || editingSchedule.value || kind === previousKind) return
  formHabitId.value = null
  formTitle.value = ''
  if (kind === 'weekly_reflection') {
    formTime.value = '20:30'
    formDays.value = [0]
    formDestination.value = 'review'
  } else if (kind === 'resurfacing') {
    formTime.value = '20:30'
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

function openCreate(kind: ReminderKind = 'checkin') {
  editingSchedule.value = null
  formKind.value = kind
  formHabitId.value = null
  formDestination.value = kind === 'weekly_reflection' ? 'review' : kind === 'habit' ? 'habits' : 'home'
  formTime.value = '20:30'
  formDays.value = kind === 'weekly_reflection' ? [0] : [...everyDay]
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
  formTitle.value = schedule.title ?? ''
  formError.value = null
  editorOpen.value = true
}

function toggleDay(day: number) {
  if (immutableDays.value) return
  if (formKind.value === 'weekly_reflection') {
    formDays.value = [day]
    return
  }
  if (formDays.value.includes(day)) {
    if (formDays.value.length > 1) formDays.value = formDays.value.filter(value => value !== day)
  } else {
    formDays.value = [...formDays.value, day].sort()
  }
}

async function saveSchedule() {
  formError.value = null
  if (!canSave.value) {
    formError.value = isFormTimeQuiet.value
      ? 'Quiet hours are 22:00 to 08:00. Choose a time from 08:00 through 21:59.'
      : 'Complete the required fields.'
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
        timezone: reminders.settings.value?.timezone || detectedTimezone.value
      })
    } else {
      await reminders.createSchedule({
        kind: formKind.value,
        habitId: formHabitId.value,
        title: formTitle.value.trim() || null,
        destination: formDestination.value,
        time: formTime.value,
        daysOfWeek: formDays.value,
        timezone: reminders.settings.value?.timezone || detectedTimezone.value,
        enabled: true
      })
    }
    editorOpen.value = false
  } catch (error: any) {
    const problem = billingMutationProblem(error)
    if (problem?.code === 'quota_exceeded') paywallOpen.value = true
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
    const problem = billingMutationProblem(error)
    if (problem?.code === 'quota_exceeded') paywallOpen.value = true
    toast.add({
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

async function confirmDetectedTimezone() {
  settingsSaving.value = true
  try {
    await reminders.updateSettings({ timezone: detectedTimezone.value })
  } catch (error: any) {
    toast.add({ title: 'Could not change timezone', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}

async function setReactivationEnabled(enabled: boolean) {
  settingsSaving.value = true
  try {
    await reminders.updateSettings({ reactivationEnabled: enabled })
  } catch (error: any) {
    toast.add({ title: 'Could not update occasional reminders', description: error?.data?.statusMessage || error?.message, color: 'error' })
  } finally {
    settingsSaving.value = false
  }
}
</script>

<template>
  <div class="space-y-5">
    <section class="space-y-4 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4 sm:p-5">
      <div class="flex items-start justify-between gap-4">
        <div class="min-w-0">
          <h4 class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Notifications</h4>
          <p class="mt-1 text-xs leading-5 text-[var(--ui-text-muted)]">
            Schedules sync across devices. At launch, only an installed mobile app with notification permission receives them.
          </p>
        </div>
        <USwitch
          :model-value="reminders.settings.value?.deliveryOptIn ?? false"
          :disabled="settingsSaving || !reminders.settings.value"
          aria-label="Allow scheduled reminder delivery"
          @update:model-value="setDeliveryOptIn"
        />
      </div>

      <slot name="device" />

      <div class="rounded-lg bg-[var(--ui-bg-muted)] px-3 py-2.5 text-xs leading-5 text-[var(--ui-text-muted)]">
        Up to 3 reminders per local day, at least 60 minutes apart. Quiet hours are 22:00–08:00. Delivery times are best effort.
      </div>

      <div v-if="reminders.settings.value" class="flex flex-wrap items-center justify-between gap-3 text-xs">
        <span class="text-[var(--ui-text-muted)]">Schedule timezone: {{ reminders.settings.value.timezone }}</span>
        <UButton
          v-if="timezoneDiffers"
          color="neutral"
          variant="outline"
          size="xs"
          :loading="settingsSaving"
          @click="confirmDetectedTimezone"
        >
          Use {{ detectedTimezone }}
        </UButton>
      </div>
    </section>

    <section class="space-y-3" aria-labelledby="notification-categories-title">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h4 id="notification-categories-title" class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Notification categories</h4>
          <p class="mt-0.5 text-xs text-[var(--ui-text-muted)]">Daily check-in, habit reminders, memories, and Weekly Review can each be paused.</p>
        </div>
        <UButton color="primary" size="sm" icon="i-lucide-plus" @click="openCreate()">Add category</UButton>
      </div>

      <div v-if="categorySchedules.length" class="space-y-2.5">
        <div
          v-for="schedule in categorySchedules"
          :key="schedule.id"
          class="flex items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3.5"
        >
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-sm font-medium text-[var(--ui-text-highlighted)]">{{ scheduleName(schedule) }}</span>
              <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
              <UBadge v-else-if="!reminders.settings.value?.deliveryOptIn || !schedule.enabled" color="neutral" variant="subtle" size="xs">Off</UBadge>
            </div>
            <p class="mt-1 text-xs text-[var(--ui-text-muted)]">{{ schedule.time }} · {{ daysLabel(schedule) }}</p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <USwitch
              :model-value="schedule.enabled && !schedule.pausedDueToDowngrade"
              size="sm"
              :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`"
              @update:model-value="toggleSchedule(schedule)"
            />
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-pencil" :aria-label="`Edit ${scheduleName(schedule)}`" @click="openEdit(schedule)" />
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="`Delete ${scheduleName(schedule)}`" @click="removeSchedule(schedule)" />
          </div>
        </div>
      </div>

      <div v-else-if="!reminders.isLoading.value" class="rounded-xl border border-dashed border-[var(--ui-border)] py-8 text-center text-xs text-[var(--ui-text-muted)]">
        No notification categories are scheduled. Nothing will be sent until you add and enable one.
      </div>

      <div class="flex items-start justify-between gap-4 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3.5">
        <div class="min-w-0">
          <div class="flex flex-wrap items-center gap-2">
            <span class="text-sm font-medium text-[var(--ui-text-highlighted)]">Occasional reminders</span>
            <UBadge v-if="!reminders.settings.value?.deliveryOptIn || !reminders.settings.value?.reactivationEnabled" color="neutral" variant="subtle" size="xs">Off</UBadge>
          </div>
          <p class="mt-1 text-xs leading-5 text-[var(--ui-text-muted)]">At most two reminders after a break, on days three and seven. Daily check-ins and automatic memories stay quiet until you return.</p>
        </div>
        <USwitch
          :model-value="reminders.settings.value?.reactivationEnabled ?? false"
          :disabled="settingsSaving || !reminders.settings.value"
          aria-label="Allow occasional reminders after a break"
          @update:model-value="setReactivationEnabled"
        />
      </div>

      <UButton to="/app/review" color="neutral" variant="ghost" icon="i-lucide-calendar-days">Weekly Review history</UButton>
    </section>

    <section class="space-y-3" aria-labelledby="advanced-reminders-title">
      <div class="flex items-center justify-between gap-3">
        <div>
          <h4 id="advanced-reminders-title" class="text-sm font-semibold text-[var(--ui-text-highlighted)]">Advanced custom schedules</h4>
          <p class="mt-0.5 text-xs text-[var(--ui-text-muted)]">Private Pro labels and destinations stay editable here.</p>
        </div>
        <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" @click="openCreate('custom')">Add custom</UButton>
      </div>

      <div v-if="customSchedules.length" class="space-y-2.5">
        <div
          v-for="schedule in customSchedules"
          :key="schedule.id"
          class="flex items-center justify-between gap-3 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-3.5"
        >
          <div class="min-w-0">
            <div class="flex flex-wrap items-center gap-2">
              <span class="truncate text-sm font-medium text-[var(--ui-text-highlighted)]">{{ scheduleName(schedule) }}</span>
              <UBadge v-if="schedule.pausedDueToDowngrade" color="warning" variant="subtle" size="xs">Paused on Free</UBadge>
              <UBadge v-else-if="!reminders.settings.value?.deliveryOptIn || !schedule.enabled" color="neutral" variant="subtle" size="xs">Off</UBadge>
            </div>
            <p class="mt-1 text-xs text-[var(--ui-text-muted)]">{{ schedule.time }} · {{ daysLabel(schedule) }}</p>
          </div>
          <div class="flex shrink-0 items-center gap-1">
            <USwitch :model-value="schedule.enabled && !schedule.pausedDueToDowngrade" size="sm" :aria-label="`${schedule.enabled ? 'Pause' : 'Enable'} ${scheduleName(schedule)}`" @update:model-value="toggleSchedule(schedule)" />
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-pencil" :aria-label="`Edit ${scheduleName(schedule)}`" @click="openEdit(schedule)" />
            <UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-trash-2" :aria-label="`Delete ${scheduleName(schedule)}`" @click="removeSchedule(schedule)" />
          </div>
        </div>
      </div>
    </section>

    <UModal
      v-model:open="editorOpen"
      :title="editingSchedule ? 'Edit reminder' : 'New reminder'"
      :ui="{
        content: 'w-[calc(100vw-2rem)] max-w-md border-0 ring-0 shadow-2xl rounded-2xl bg-[var(--ui-bg)]',
        header: 'p-4 border-b border-[var(--ui-border)]',
        body: 'p-5',
        footer: 'p-4 border-t border-[var(--ui-border)] flex justify-end gap-2'
      }"
    >
      <template #body>
        <div class="space-y-4">
          <div class="space-y-1.5">
            <label for="reminder-kind" class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Type</label>
            <select id="reminder-kind" v-model="formKind" :disabled="Boolean(editingSchedule)" class="min-h-10 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm">
              <option value="checkin">Daily check-in</option>
              <option value="resurfacing">Meaningful memory</option>
              <option value="weekly_reflection" :disabled="!billing.isPro.value">Weekly Review — Pro</option>
              <option value="habit" :disabled="!billing.isPro.value">Habit — Pro</option>
              <option value="custom" :disabled="!billing.isPro.value">Custom — Pro</option>
            </select>
          </div>

          <div v-if="formKind === 'habit'" class="space-y-1.5">
            <label for="reminder-habit" class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Habit</label>
            <select id="reminder-habit" v-model="formHabitId" :disabled="Boolean(editingSchedule)" class="min-h-10 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm">
              <option :value="null" disabled>Choose a habit</option>
              <option v-for="habit in availableHabits" :key="habit.id" :value="habit.id">{{ habit.title }}</option>
            </select>
          </div>

          <div v-if="formKind === 'custom'" class="space-y-1.5">
            <label for="reminder-label" class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Label</label>
            <input id="reminder-label" v-model="formTitle" maxlength="60" class="min-h-10 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm" placeholder="A short private label">
            <p class="text-xs text-[var(--ui-text-muted)]">The label is never included in lock-screen notification copy.</p>
          </div>

          <div v-if="formKind === 'custom'" class="space-y-1.5">
            <label for="reminder-destination" class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Open</label>
            <select id="reminder-destination" v-model="formDestination" class="min-h-10 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm">
              <option value="home">Today</option>
              <option value="journal">Journal</option>
              <option value="habits">Habits</option>
              <option value="story">My Story</option>
            </select>
          </div>

          <div class="space-y-1.5">
            <label for="reminder-time" class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Local time</label>
            <input id="reminder-time" v-model="formTime" type="time" class="min-h-10 w-full rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg)] px-3 text-sm">
            <p v-if="isFormTimeQuiet" class="text-xs text-amber-700 dark:text-amber-300">Quiet hours are 22:00–08:00. Choose a time from 08:00 through 21:59.</p>
          </div>

          <fieldset class="space-y-2">
            <legend class="text-xs font-semibold text-[var(--ui-text-highlighted)]">Days</legend>
            <div class="flex flex-wrap gap-1.5">
              <button
                v-for="(label, day) in weekdayLabels"
                :key="day"
                type="button"
                class="size-9 rounded-lg text-xs font-semibold"
                :class="formDays.includes(day) ? 'bg-[var(--ui-primary)] text-white' : 'border border-[var(--ui-border)] text-[var(--ui-text-muted)]'"
                :disabled="immutableDays"
                :aria-pressed="formDays.includes(day)"
                @click="toggleDay(day)"
              >{{ label }}</button>
            </div>
            <p v-if="immutableDays" class="text-xs text-[var(--ui-text-muted)]">This reminder runs every day.</p>
          </fieldset>

          <p v-if="formError" class="text-xs text-red-600 dark:text-red-400">{{ formError }}</p>
        </div>
      </template>

      <template #footer>
        <UButton color="neutral" variant="outline" @click="editorOpen = false">Cancel</UButton>
        <UButton color="primary" :loading="saving" :disabled="!canSave" @click="saveSchedule">Save reminder</UButton>
      </template>
    </UModal>

    <PaywallModal v-model:open="paywallOpen" reason="reminder_schedules" />
  </div>
</template>
