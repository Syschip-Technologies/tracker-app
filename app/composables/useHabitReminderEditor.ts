import { computed, ref, watch, type Ref } from 'vue'
import type { Habit } from '~~/lib/domain/habits'
import { validateScheduleTime, type HabitReminderMode, type ReminderSchedule } from '~~/lib/domain/reminders'
import { orderWeekdayLabels } from '~~/lib/domain/weekStart'

const weekdays = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']

function formatTime12h(timeStr: string): string {
  if (!/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr)) return timeStr
  const [hoursStr, minutesStr] = timeStr.split(':')
  const hours = Number(hoursStr)
  const period = hours >= 12 ? 'PM' : 'AM'
  const displayHours = hours % 12 || 12
  return `${displayHours}:${minutesStr} ${period}`
}

/** A wizard draft, not a historical habit configuration or a second schedule store. */
export function useHabitReminderEditor(open: Ref<boolean>) {
  const reminders = useReminders()
  const native = useNativeCapabilities()
  const user = useSupabaseUser()
  const { weekStartsOn } = useUserPreferences()
  const enabled = ref(false)
  const time = ref('20:30')
  const daysOfWeek = ref([0, 1, 2, 3, 4, 5, 6])
  const habitReminderMode = ref<HabitReminderMode>('selected_days')
  const loading = ref(false)
  const ready = ref(false)
  const error = ref<string | null>(null)
  const conflict = ref(false)
  const permissionPending = ref(false)
  const permissionMessage = ref<string | null>(null)
  const schedule = ref<ReminderSchedule | null>(null)
  const savedHabit = ref<Habit | null>(null)
  const savedSignature = ref('')
  const baseline = ref('')
  let habitId: string | null = null
  let generation = 0
  let draftOperation = 0
  let pendingCreate: { enabled: boolean; time: string; daysOfWeek: number[]; timezone: string; habitReminderMode: HabitReminderMode } | null = null
  const signature = () => JSON.stringify([enabled.value, time.value, [...daysOfWeek.value].sort(), habitReminderMode.value])
  const scheduleSignature = (row: Pick<ReminderSchedule, 'enabled' | 'time' | 'daysOfWeek' | 'habitReminderMode'>) =>
    JSON.stringify([row.enabled, row.time, [...row.daysOfWeek].sort(), row.habitReminderMode ?? 'selected_days'])
  const dirty = computed(() => baseline.value !== '' && signature() !== baseline.value)
  const timezone = computed(() => reminders.settings.value?.timezone ?? '')
  const deliveryOptIn = computed(() => reminders.settings.value?.deliveryOptIn === true)
  const orderedDays = computed(() => orderWeekdayLabels([0, 1, 2, 3, 4, 5, 6] as const, weekStartsOn.value)
    .filter(day => daysOfWeek.value.includes(day)))
  const timeError = computed(() => enabled.value && !validateScheduleTime(time.value, 'habit').valid
    ? 'Choose a valid reminder time.' : null)
  const daysError = computed(() => enabled.value && !daysOfWeek.value.length ? 'Choose at least one reminder day.' : null)
  const validationError = computed(() => {
    if (permissionPending.value) return 'Finish allowing notifications before saving.'
    if (loading.value) return 'Loading this habit’s reminder…'
    if (!ready.value) return 'Reload the reminder before saving.'
    if (conflict.value) return 'The reminder changed elsewhere. Reload it before saving; your draft is still here.'
    return timeError.value || daysError.value
  })
  const summarySegments = computed<string[]>(() => {
    if (!ready.value) return [loading.value ? 'Loading…' : 'Unavailable — reload']
    if (!enabled.value) return ['Off']
    const segments = [
      formatTime12h(time.value),
      daysOfWeek.value.length === 7 ? 'Every day' : orderedDays.value.map(day => weekdays[day]).join(', ')
    ]
    if (habitReminderMode.value === 'when_due') segments.push('Only when due')
    if (!deliveryOptIn.value) segments.push('Delivery off')
    return segments
  })
  const summary = computed(() => summarySegments.value.join(' · '))

  function reset() {
    generation += 1
    habitId = null
    pendingCreate = null
    enabled.value = false
    time.value = '20:30'
    daysOfWeek.value = [0, 1, 2, 3, 4, 5, 6]
    habitReminderMode.value = 'selected_days'
    loading.value = ready.value = conflict.value = permissionPending.value = false
    error.value = permissionMessage.value = null
    schedule.value = savedHabit.value = null
    savedSignature.value = baseline.value = ''
  }

  function applySchedule(current: ReminderSchedule | null) {
    schedule.value = current ? { ...current, daysOfWeek: [...current.daysOfWeek] } : null
    pendingCreate = null
    enabled.value = current?.enabled ?? false
    time.value = current?.time ?? '20:30'
    daysOfWeek.value = [...(current?.daysOfWeek ?? [0, 1, 2, 3, 4, 5, 6])]
    habitReminderMode.value = current?.habitReminderMode ?? 'selected_days'
    baseline.value = signature()
    conflict.value = false
    ready.value = true
  }

  async function load(id: string | null, force = false) {
    const request = ++generation
    const operation = draftOperation
    habitId = id
    const cached = force ? null : reminders.getCachedSchedules()
    loading.value = cached === null
    ready.value = false
    error.value = null
    if (cached) applySchedule(cached.find(row => row.kind === 'habit' && row.habitId === id) ?? null)
    const previous = schedule.value
    try {
      const rows = await reminders.fetchSchedules()
      if (request !== generation || !open.value || operation !== draftOperation) return
      const current = rows.find(row => row.kind === 'habit' && row.habitId === id) ?? null
      if (!cached || !dirty.value) applySchedule(current)
      else if (current?.id !== previous?.id || current?.revision !== previous?.revision) {
        conflict.value = true
        error.value = 'The reminder changed elsewhere. Your draft is preserved. Reload to use the saved reminder.'
      }
    } catch {
      // A refresh failure does not turn confirmed cached data into an empty state.
      if (request === generation && operation === draftOperation && !cached) {
        error.value = 'Could not load this habit’s reminder. Your draft is unchanged.'
      }
    } finally {
      if (request === generation && operation === draftOperation) loading.value = false
    }
  }

  // Turning the reminder on asks for this device's permission when it isn't granted (owner, 2026-11-27); the system
  // prompt is the consent, as with "Allow notifications". With permission already granted it never turns on account
  // delivery silently: that stays the card's explicit tap. Switching off before setup finishes skips the account write.
  let automaticRequest = 0
  function setEnabled(value: boolean) {
    enabled.value = value
    automaticRequest += 1
    if (value) void allowNotifications({ automatic: automaticRequest })
  }

  async function allowNotifications(options: { automatic?: number } = {}) {
    if (!native.isNative() || permissionPending.value || !ready.value) return
    draftOperation += 1
    const request = generation
    const automatic = options.automatic !== undefined
    const stillWanted = () => !automatic || (options.automatic === automaticRequest && enabled.value)
    permissionPending.value = true
    permissionMessage.value = null
    try {
      if (automatic) {
        const configured = await native.isPushNotificationsConfigured()
        const permission = configured ? await native.checkPushPermissions() : null
        if (request !== generation || !open.value) return
        if (!configured || permission?.receive === 'granted' || !stillWanted()) return
      }
      const wasAllowed = deliveryOptIn.value
      const result = await native.requestAndRegisterPushDevice()
      if (request !== generation || !open.value) return
      if (!result.ok) {
        permissionMessage.value = result.reason === 'permission-denied'
          ? 'Allow notifications in system settings, then try again. You can still save this habit.'
          : 'This device could not enable notifications. You can still save this habit.'
        return
      }
      if (request !== generation || !open.value || !stillWanted()) return
      await reminders.updateSettings({ deliveryOptIn: true })
      if (!wasAllowed && request === generation && open.value) await refreshAfterAccountChange()
      if (request === generation) permissionMessage.value = 'Notifications allowed for this account.'
    } catch {
      if (request === generation) permissionMessage.value = 'Could not allow notifications. You can still save this habit.'
    } finally {
      if (request === generation) permissionPending.value = false
    }
  }

  // Our own account-consent/time-zone edit advances every schedule revision.
  // Rebase only that exact, otherwise unchanged revision; never accept an
  // intervening edit from another device or overwrite the wizard's draft.
  async function refreshAfterAccountChange() {
    if (!schedule.value) return
    draftOperation += 1
    const previous = schedule.value
    const request = generation
    loading.value = true
    try {
      const rows = await reminders.fetchSchedules()
      if (request !== generation || !open.value) return
      const latest = rows.find(row => row.id === previous.id)
      const content = (row: ReminderSchedule) => JSON.stringify([
        row.kind, row.habitId, row.title, row.destination, row.time, row.daysOfWeek,
        row.habitReminderMode ?? 'selected_days',
        row.enabled, row.pausedDueToDowngrade
      ])
      if (latest && latest.revision === previous.revision + 1 && content(latest) === content(previous)) {
        schedule.value = { ...latest, daysOfWeek: [...latest.daysOfWeek] }
      } else {
        conflict.value = true
        error.value = 'The reminder changed elsewhere. Your draft is preserved. Reload to use the saved reminder.'
      }
    } catch {
      if (request === generation) {
        conflict.value = true
        error.value = 'Account settings changed, but this reminder could not be refreshed. Reload it before saving.'
      }
    } finally {
      if (request === generation) loading.value = false
    }
  }

  async function saveReminder(id: string) {
    if (validationError.value) throw new Error(validationError.value)
    const request = generation
    const patch = { enabled: enabled.value, time: time.value, daysOfWeek: [...daysOfWeek.value], timezone: timezone.value,
      habitReminderMode: habitReminderMode.value }
    try {
      if (pendingCreate) {
        // A timeout may have committed the create. Reconcile the unique habit
        // allocation before retrying, including when the user now chooses Off.
        const rows = await reminders.fetchSchedules()
        if (request !== generation || !open.value) throw new Error('Habit editor changed.')
        const existing = rows.find(row => row.kind === 'habit' && row.habitId === id)
        if (existing) {
          if (scheduleSignature(existing) !== scheduleSignature(pendingCreate)
            || existing.timezone !== pendingCreate.timezone) {
            throw Object.assign(new Error('Reminder changed elsewhere.'), { statusCode: 409 })
          }
          schedule.value = { ...existing, daysOfWeek: [...existing.daysOfWeek] }
          baseline.value = scheduleSignature(existing)
        }
        pendingCreate = null
      }
      if (!dirty.value) { error.value = null; return }
      if (!schedule.value && enabled.value) pendingCreate = patch
      const current = schedule.value
        ? await reminders.updateSchedule(schedule.value.id, patch, schedule.value.revision)
        : enabled.value ? await reminders.createSchedule({ ...patch, kind: 'habit', habitId: id, destination: 'habits' }) : null
      if (request !== generation || !open.value) throw new Error('Habit editor changed.')
      schedule.value = current
      pendingCreate = null
      baseline.value = signature()
      error.value = null
    } catch (cause: any) {
      if (request === generation) {
        conflict.value = (cause?.statusCode ?? cause?.status ?? cause?.response?.status) === 409
        error.value = conflict.value
          ? 'The reminder changed elsewhere. Your draft is preserved. Reload to use the saved reminder.'
          : 'The habit is saved, but its reminder could not be saved. Retry to save only the reminder.'
      }
      throw cause
    }
  }

  // A successful first save is retained across reminder failures. Unchanged retries
  // never create another habit or another configuration version.
  async function save(habitSignature: string, persist: (previous: Habit | null) => Promise<Habit | null>) {
    if (validationError.value) throw new Error(validationError.value)
    draftOperation += 1
    const request = generation
    if (!savedHabit.value || savedSignature.value !== habitSignature) {
      const persisted = await persist(savedHabit.value)
      if (request !== generation || !open.value) throw new Error('Habit editor changed.')
      if (!persisted) throw new Error('The saved habit could not be loaded. Reopen it before setting a reminder.')
      savedHabit.value = persisted
      savedSignature.value = habitSignature
      habitId = persisted.id
    }
    await saveReminder(savedHabit.value.id)
    return savedHabit.value
  }

  watch(open, value => { if (!value) reset() }, { flush: 'sync' })
  watch(() => {
    const owner = user.value as { id?: string; sub?: string } | null
    return owner?.id ?? owner?.sub
  }, reset, { flush: 'sync' })

  return { enabled, time, daysOfWeek, habitReminderMode, loading, ready, error, conflict, dirty, summary, summarySegments, timezone,
    deliveryOptIn, permissionPending, permissionMessage, savedHabit, validationError, timeError, daysError,
    reset, load, reload: () => load(habitId, true), setEnabled, allowNotifications, refreshAfterAccountChange, save }
}
