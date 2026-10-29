<!--
  Invariants:
  Fullscreen flow with question-first hierarchy, numbered/swipe step navigation and safe-area footer; native Back goes to the previous step before leaving.
  Moving forward (Next, dots or swipe) and saving re-validate every earlier step and jump to the first invalid one; swipe ignores non-touch input and interactive targets. Save errors map back to step 1 or 4.
  The habit and its reminder save through useHabitReminderEditor: once the habit is saved, a failed reminder keeps the saved habit (step 4) and discard only drops remaining edits.
  After create: open the habit detail, close the manager, navigate to /app/habits keeping mobileShell=1 (warning toast if navigation fails).
  Every supported configuration must round-trip with web's AddHabitModal.
-->
<script setup lang="ts">
import type { ModalHabit } from '~/composables/useHabitsApi'
import { habitCountPresetCatalog, habitMeasuredUnitCatalog, type Habit } from '~~/lib/domain/habits'

type TimeFormat = 'minutes' | 'hours' | 'hh:mm' | 'mm:ss' | 'hh:mm:ss'
type TimeParts = { hh?: number; mm?: number; ss?: number }
type StepSwipe = { pointerId: number; startX: number; startY: number; startedAt: number }
type QuantityPreset = keyof typeof habitCountPresetCatalog | 'custom'

const { isOpen, mode, targetHabit, hasEntries, requestRevision, close, suspended, resuming, suspendForManagement } = useAddHabit()
const reminderEditor = useHabitReminderEditor(computed(() => isOpen.value || suspended.value))
const habitsApi = useHabitsApi()
const habitsManager = useHabitsManager()
const mobileHabitDetailRequest = useMobileHabitDetailRequest()
const route = useRoute()
const today = useTodayKeyState()
const { weekStartsOn } = useUserPreferences()
const toast = useToast()
const { useMobileShell } = useMobileShellRuntime()
const { content: mobileSelectContent } = useMobileFloatingContent({ sideOffset: 6, mobile: useMobileShell })
const billingPaywall = useBillingPaywall()

const flowOpen = computed({
  get: () => isOpen.value,
  set: (value: boolean) => {
    if (!value) requestClose()
  }
})

const step = ref(1)
const title = ref('')
const description = ref('')
const trackingMode = ref<'boolean' | 'measured'>('boolean')
const direction = ref<'at-least' | 'at-most'>('at-least')
const booleanCount = ref(1)
const booleanInterval = ref(1)
const booleanUnit = ref<'day' | 'week' | 'month'>('day')
const oncePerDay = ref(true)
const measurementCategory = ref<'count' | 'time' | 'distance' | 'volume' | 'weight' | 'energy' | 'money'>('time')
const goalValue = ref(1)
const goalUnit = ref('min')
const countLabelSingular = ref('time')
const countLabelPlural = ref('times')
const quantityPreset = ref<QuantityPreset>('steps')
const timeFormat = ref<TimeFormat>('minutes')
const timeParts = ref<TimeParts>({ hh: 0, mm: 0, ss: 0 })
const cadenceInterval = ref(1)
const cadenceUnit = ref<'day' | 'week' | 'month'>('day')
const missedEntryMode = ref<'neutral' | 'not-done'>('not-done')
const startDate = ref(today.value)
const endDate = ref('')
const saving = ref(false)
const error = ref<string | null>(null)
const discardOpen = ref(false)
const applyScope = ref<'future' | 'history'>('future')
const baseline = ref('')
const initialConfigSignature = ref('')
const hydrating = ref(false)
const stepSwipeOffset = ref(0)
const stepSwipeActive = ref(false)
let stepSwipe: StepSwipe | null = null
let suppressSwipeClick = false

useMobileOverlayBack(discardOpen, () => { discardOpen.value = false })

const steps = Array.from({ length: 5 }, (_, index) => index + 1)
const measurementCategories = [
  { label: 'Time', value: 'time' },
  { label: 'Distance', value: 'distance' },
  { label: 'Volume', value: 'volume' },
  { label: 'Weight', value: 'weight' },
  { label: 'Energy', value: 'energy' },
  { label: 'Money', value: 'money' },
  { type: 'separator' },
  { label: 'Quantity (Custom)', value: 'count' }
] as any[]
const quantityPresetOptions = [
  { label: 'Steps', value: 'steps' },
  { label: 'Reps', value: 'reps' },
  { label: 'Pages', value: 'pages' },
  { label: 'Servings', value: 'servings' },
  { type: 'separator' },
  { label: 'Custom', value: 'custom' }
] as any[]
const directionOptions = [
  { label: 'At least', value: 'at-least' },
  { label: 'Limit to', value: 'at-most' }
]
const timeFormats = [
  { label: 'Minutes', value: 'minutes' },
  { label: 'Hours', value: 'hours' },
  { label: 'Hours : minutes', value: 'hh:mm' },
  { label: 'Minutes : seconds', value: 'mm:ss' },
  { label: 'Hours : minutes : seconds', value: 'hh:mm:ss' }
]
const cadenceUnits = [
  { label: 'day', value: 'day' },
  { label: 'week', value: 'week' },
  { label: 'month', value: 'month' }
]

const oncePerDayToggleCopy = computed(() => oncePerDay.value
  ? {
      title: 'One check per day',
      description: 'The day is marked as done or not done.',
      example: 'e.g. Sleep by 11'
    }
  : {
      title: 'Count each time',
      description: 'Each time you do it counts toward your goal.',
      example: 'e.g. Drink water'
    })
const isDailyOncePerDay = computed(() => oncePerDay.value
  && booleanInterval.value === 1
  && booleanUnit.value === 'day')
const isDailyBinaryCheck = computed(() => isDailyOncePerDay.value && booleanCount.value === 1)
const booleanDirectionOptions = computed(() => isDailyBinaryCheck.value
  ? [
      { label: 'Do', value: 'at-least' },
      { label: 'Avoid', value: 'at-most' }
    ]
  : [
      { label: 'At least', value: 'at-least' },
      { label: 'Limit to', value: 'at-most' }
    ])

const isEditMode = computed(() => mode.value === 'edit' && Boolean(targetHabit.value))
const currentConfigSignature = computed(() => {
  const draft = buildHabit()
  return JSON.stringify([draft.frequency, draft.tracking])
})
const configChangeRequiresScope = computed(() => isEditMode.value
  && initialConfigSignature.value !== '' && currentConfigSignature.value !== initialConfigSignature.value)
const scopeSelectorVisible = computed(() => configChangeRequiresScope.value && hasEntries.value)
watch(scopeSelectorVisible, visible => { if (!visible) applyScope.value = 'future' }, { flush: 'sync' })
const isDirty = computed(() => {
  if (!flowOpen.value) return false
  if (reminderEditor.dirty.value || reminderEditor.savedHabit.value) return true
  if (isEditMode.value) return JSON.stringify(buildHabit()) !== baseline.value || applyScope.value !== 'future'
  return title.value.trim() !== '' || description.value.trim() !== '' || step.value > 1
})
const usesTimeParts = computed(() => measurementCategory.value === 'time'
  && !['minutes', 'hours'].includes(timeFormat.value))
const timeUnitLabel = computed(() => {
  if (timeFormat.value === 'hours') return goalValue.value === 1 ? 'hr' : 'hrs'
  return goalValue.value === 1 ? 'min' : 'mins'
})
const measurementUnitOptions = computed(() => {
  if (measurementCategory.value === 'count' || measurementCategory.value === 'time') return []
  const options = habitMeasuredUnitCatalog[measurementCategory.value] ?? []
  if (!goalUnit.value || options.some(option => option.value === goalUnit.value)) return options
  return [{ label: goalUnit.value, value: goalUnit.value, description: 'Existing unit' }, ...options]
})
const timeGoalLabel = computed(() => {
  if (!usesTimeParts.value) return `${goalValue.value} ${timeFormat.value === 'hours' ? 'hr' : 'min'}`
  const hh = timeParts.value.hh ?? 0
  const mm = timeParts.value.mm ?? 0
  const ss = timeParts.value.ss ?? 0
  if (timeFormat.value === 'mm:ss') return `${mm}:${String(ss).padStart(2, '0')}`
  if (timeFormat.value === 'hh:mm:ss') return `${hh}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`
  return `${hh}:${String(mm).padStart(2, '0')}`
})
const measuredGoalUnit = computed(() => {
  if (measurementCategory.value === 'count') return goalValue.value === 1 ? countLabelSingular.value : countLabelPlural.value
  return goalUnit.value
})
const cadenceLabel = (interval: number, unit: 'day' | 'week' | 'month') => interval === 1
  ? `per ${unit}`
  : `every ${interval} ${unit}s`
const trackingSummary = computed(() => {
  if (trackingMode.value === 'boolean') {
    if (isDailyBinaryCheck.value) return direction.value === 'at-most' ? 'Avoid each day' : 'Do each day'
    const frequency = booleanCount.value === 1 ? 'once' : `${booleanCount.value} times`
    return `${direction.value === 'at-most' ? 'Limit to' : 'At least'} ${frequency} ${cadenceLabel(booleanInterval.value, booleanUnit.value)}`
  }
  const goal = measurementCategory.value === 'time'
    ? timeGoalLabel.value
    : `${goalValue.value} ${measuredGoalUnit.value || measurementCategory.value}`
  return `${direction.value === 'at-most' ? 'Limit to' : 'At least'} ${goal} ${cadenceLabel(cadenceInterval.value, cadenceUnit.value)}`
})
const reviewDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC'
})
const formatReviewDate = (dateKey: string) => reviewDateFormatter.format(new Date(`${dateKey}T12:00:00Z`))
const reviewSchedule = computed(() => endDate.value
  ? `${formatReviewDate(startDate.value)} – ${formatReviewDate(endDate.value)}`
  : `From ${formatReviewDate(startDate.value)}`)

function reset() {
  reminderEditor.reset()
  hydrating.value = true
  initialConfigSignature.value = ''
  step.value = 1
  title.value = ''
  description.value = ''
  trackingMode.value = 'boolean'
  direction.value = 'at-least'
  booleanCount.value = 1
  booleanInterval.value = 1
  booleanUnit.value = 'day'
  oncePerDay.value = true
  measurementCategory.value = 'time'
  goalValue.value = 1
  goalUnit.value = 'min'
  countLabelSingular.value = 'time'
  countLabelPlural.value = 'times'
  quantityPreset.value = 'steps'
  timeFormat.value = 'minutes'
  timeParts.value = { hh: 0, mm: 0, ss: 0 }
  cadenceInterval.value = 1
  cadenceUnit.value = 'day'
  missedEntryMode.value = 'not-done'
  startDate.value = today.value
  endDate.value = ''
  error.value = null
  saving.value = false
  applyScope.value = 'future'
  baseline.value = ''
  hydrating.value = false
}

function hydrate(habit: Habit) {
  reset()
  hydrating.value = true
  const config = habit.currentConfig
  title.value = habit.title
  description.value = habit.description ?? ''
  startDate.value = habit.startDate
  endDate.value = habit.endDate ?? ''
  missedEntryMode.value = habit.missedEntryMode
  trackingMode.value = config?.trackingMode ?? 'boolean'
  direction.value = config?.direction ?? 'at-least'

  if (config?.trackingMode === 'boolean' && config.boolean) {
    booleanCount.value = config.boolean.count
    booleanInterval.value = config.boolean.interval
    booleanUnit.value = config.boolean.unit
    oncePerDay.value = Boolean(config.boolean.oncePerDay)
  }

  if (config?.trackingMode === 'measured' && config.measured) {
    const measured = config.measured
    measurementCategory.value = measured.category
    cadenceInterval.value = measured.cadenceInterval
    cadenceUnit.value = measured.cadenceUnit
    if (measured.category === 'count') {
      goalValue.value = measured.everyCount ?? 1
      countLabelSingular.value = measured.countLabelSingular || 'time'
      countLabelPlural.value = measured.countLabelPlural || measured.countLabelSingular || 'times'
      goalUnit.value = countLabelPlural.value
      const matchingPreset = Object.entries(habitCountPresetCatalog).find(([, labels]) => (
        labels.singular === countLabelSingular.value.trim().toLowerCase()
        && labels.plural === countLabelPlural.value.trim().toLowerCase()
      ))?.[0] as keyof typeof habitCountPresetCatalog | undefined
      quantityPreset.value = matchingPreset ?? 'custom'
    } else if (measured.category === 'time') {
      timeFormat.value = measured.timeFormat ?? 'minutes'
      goalValue.value = measured.goalValue ?? 1
      goalUnit.value = measured.goalUnit || measured.unit || (measured.timeFormat === 'hours' ? 'hr' : 'min')
      timeParts.value = { ...(measured.goalParts ?? { hh: 0, mm: 0, ss: 0 }) }
    } else {
      goalValue.value = measured.goalValue ?? 1
      goalUnit.value = measured.goalUnit || measured.unit || ''
    }
  }

  hydrating.value = false
  baseline.value = JSON.stringify(buildHabit())
  initialConfigSignature.value = currentConfigSignature.value
}

watch([flowOpen, requestRevision], ([open]) => {
  if (!open) return
  if (resuming.value) return
  const habit = targetHabit.value as Habit | null
  if (mode.value === 'edit' && habit) hydrate(habit)
  else reset()
  if (mode.value === 'edit') step.value = 5
  void reminderEditor.load(mode.value === 'edit' ? habit?.id ?? null : null)
}, { immediate: true })

watch(measurementCategory, (category) => {
  if (hydrating.value) return
  const defaults: Record<string, string> = {
    count: 'times', time: 'min', distance: 'km', volume: 'ml', weight: 'kg', energy: 'kcal', money: '$'
  }
  goalUnit.value = defaults[category] ?? ''
  goalValue.value = 1
  if (category === 'count') {
    quantityPreset.value = 'steps'
    countLabelSingular.value = habitCountPresetCatalog.steps.singular
    countLabelPlural.value = habitCountPresetCatalog.steps.plural
  }
  if (category === 'time') {
    timeFormat.value = 'minutes'
    timeParts.value = { hh: 0, mm: 0, ss: 0 }
  }
}, { flush: 'sync' })

watch(quantityPreset, (preset) => {
  if (hydrating.value || measurementCategory.value !== 'count') return
  if (preset === 'custom') {
    countLabelSingular.value = ''
    countLabelPlural.value = ''
    return
  }
  const labels = habitCountPresetCatalog[preset]
  countLabelSingular.value = labels.singular
  countLabelPlural.value = labels.plural
})

watch(timeFormat, (format) => {
  if (measurementCategory.value !== 'time' || hydrating.value) return
  goalUnit.value = format === 'hours' ? 'hr' : 'min'
})

watch(isDailyOncePerDay, (enabled) => {
  if (!enabled || hydrating.value) return
  booleanCount.value = 1
})

watch(direction, (value) => {
  if (hydrating.value || isEditMode.value) return
  missedEntryMode.value = value === 'at-most' ? 'neutral' : 'not-done'
})

function requestClose() {
  if (saving.value) return
  if (isDirty.value) {
    discardOpen.value = true
    return
  }
  close()
}

function handleNativeBack() {
  if (saving.value) return
  if (step.value > 1) {
    back()
    return
  }
  requestClose()
}

function discard() {
  discardOpen.value = false
  reset()
  close()
}

// Names are unique per account (archived habits included, server assertHabitTitleAvailable), so a taken name is
// shown on the name field as it is typed. Hidden while saving: the optimistic create carries the same name.
const titleConflict = computed(() => {
  const name = title.value.trim().toLocaleLowerCase()
  if (!name || saving.value) return null
  const selfId = isEditMode.value ? targetHabit.value?.id : reminderEditor.savedHabit.value?.id
  return (habitsApi.items.value || []).find(habit => habit.id !== selfId && habit.title.trim().toLocaleLowerCase() === name) ?? null
})
const takenTitleMessage = (name: string, archived: boolean) => archived
  ? `An archived habit is already called “${name}”. Restore it from Manage habits, or choose another name.`
  : `You already have a habit called “${name}”. Choose another name.`
const titleConflictMessage = computed(() => titleConflict.value
  ? takenTitleMessage(titleConflict.value.title.trim(), Boolean(titleConflict.value.archivedAt))
  : null)

function stepValidationError(stepNumber: number) {
  if (stepNumber === 1 && !title.value.trim()) return 'Give this habit a name.'
  if (stepNumber === 1 && titleConflictMessage.value) return titleConflictMessage.value
  if (stepNumber === 3 && trackingMode.value === 'boolean' && (![booleanCount.value, booleanInterval.value].every(Number.isFinite) || booleanCount.value < 1 || booleanInterval.value < 1)) return 'Use whole numbers of 1 or more for the goal and schedule.'
  if (stepNumber === 3 && trackingMode.value === 'measured' && (!Number.isFinite(cadenceInterval.value) || cadenceInterval.value < 1)) return 'Choose a schedule of 1 or more.'
  if (stepNumber === 3 && trackingMode.value === 'measured' && measurementCategory.value === 'count' && (!countLabelSingular.value.trim() || !countLabelPlural.value.trim())) return 'Add both the singular and plural names for what you count.'
  if (stepNumber === 3 && trackingMode.value === 'measured' && usesTimeParts.value && !Object.values(timeParts.value).some(value => Number(value) > 0)) return 'Set a time goal greater than zero.'
  if (stepNumber === 3 && trackingMode.value === 'measured' && !usesTimeParts.value && (!Number.isFinite(goalValue.value) || goalValue.value <= 0)) return 'Set a goal greater than zero.'
  if (stepNumber === 3 && trackingMode.value === 'measured' && !['count', 'time'].includes(measurementCategory.value) && !goalUnit.value) return 'Choose a unit for your goal.'
  if (stepNumber === 4 && !startDate.value) return 'Choose a start date.'
  if (stepNumber === 4 && endDate.value && endDate.value < startDate.value) return 'The end date must be on or after the start date.'
  if (stepNumber === 4 && reminderEditor.validationError.value) return reminderEditor.validationError.value
  return null
}

function goToStep(targetStep: number) {
  if (saving.value) return
  const nextStep = Math.min(5, Math.max(1, targetStep))
  error.value = null
  if (nextStep <= step.value) {
    step.value = nextStep
    return
  }

  for (let candidate = 1; candidate < nextStep; candidate += 1) {
    const validationError = stepValidationError(candidate)
    if (!validationError) continue
    step.value = candidate
    error.value = validationError
    return
  }

  step.value = nextStep
}

function next() {
  goToStep(step.value + 1)
}

function back() {
  goToStep(step.value - 1)
}

function startStepSwipe(event: PointerEvent) {
  if (saving.value || event.pointerType !== 'touch') return
  if ((event.target as HTMLElement).closest('button, a, input, textarea, select, [contenteditable="true"]')) return
  stepSwipe = { pointerId: event.pointerId, startX: event.clientX, startY: event.clientY, startedAt: performance.now() }
  ;(event.currentTarget as HTMLElement).setPointerCapture?.(event.pointerId)
}

function moveStepSwipe(event: PointerEvent) {
  if (!stepSwipe || stepSwipe.pointerId !== event.pointerId) return
  const deltaX = event.clientX - stepSwipe.startX
  const deltaY = event.clientY - stepSwipe.startY
  if (!stepSwipeActive.value && (Math.abs(deltaX) < 10 || Math.abs(deltaX) <= Math.abs(deltaY) * 1.15)) return
  stepSwipeActive.value = true
  if (event.cancelable) event.preventDefault()
  stepSwipeOffset.value = Math.max(-44, Math.min(44, deltaX * 0.28))
}

function finishStepSwipe(event?: PointerEvent) {
  if (!stepSwipe || (event && stepSwipe.pointerId !== event.pointerId)) return
  const deltaX = event ? event.clientX - stepSwipe.startX : 0
  const deltaY = event ? event.clientY - stepSwipe.startY : 0
  const elapsed = performance.now() - stepSwipe.startedAt
  const shouldNavigate = stepSwipeActive.value
    && Math.abs(deltaX) >= 54
    && Math.abs(deltaX) > Math.abs(deltaY) * 1.2
    && elapsed < 900

  stepSwipe = null
  stepSwipeActive.value = false
  if (shouldNavigate) {
    suppressSwipeClick = true
    if (deltaX < 0 && step.value < steps.length) next()
    else if (deltaX > 0 && step.value > 1) back()
  }
  requestAnimationFrame(() => { stepSwipeOffset.value = 0 })
}

function suppressClickAfterSwipe(event: MouseEvent) {
  if (!suppressSwipeClick) return
  suppressSwipeClick = false
  event.preventDefault()
  event.stopPropagation()
}

function buildHabit(): ModalHabit {
  const measurement = measurementCategory.value === 'count'
    ? {
        category: 'count' as const,
        count: {
          amount: goalValue.value,
          interval: cadenceInterval.value,
          unit: cadenceUnit.value,
          labels: {
            singular: countLabelSingular.value.trim() || 'time',
            plural: countLabelPlural.value.trim() || 'times'
          }
        },
        cadence: { interval: cadenceInterval.value, unit: cadenceUnit.value }
      }
    : measurementCategory.value === 'time'
      ? {
          category: 'time' as const,
          format: timeFormat.value,
          ...(usesTimeParts.value
            ? { parts: { ...timeParts.value } }
            : {
                goal: {
                  direction: direction.value,
                  value: goalValue.value,
                  unit: timeFormat.value === 'hours' ? 'hr' : 'min'
                },
                unit: timeFormat.value === 'hours' ? 'hr' : 'min'
              }),
          cadence: { interval: cadenceInterval.value, unit: cadenceUnit.value }
        }
      : {
          category: measurementCategory.value,
          goal: { direction: direction.value, value: goalValue.value, unit: goalUnit.value },
          unit: goalUnit.value,
          cadence: { interval: cadenceInterval.value, unit: cadenceUnit.value }
        }

  return {
    title: title.value.trim(),
    description: description.value.trim() || null,
    startDate: startDate.value,
    endDate: endDate.value || null,
    missedEntryMode: missedEntryMode.value,
    frequency: trackingMode.value === 'boolean'
      ? { count: booleanCount.value, interval: booleanInterval.value, unit: booleanUnit.value }
      : undefined,
    tracking: {
      mode: trackingMode.value,
      direction: direction.value,
      oncePerDay: trackingMode.value === 'boolean' ? oncePerDay.value : undefined,
      measurement: trackingMode.value === 'measured' ? measurement : undefined
    }
  }
}

async function saveHabit() {
  if (saving.value) return
  for (let candidate = 1; candidate <= 4; candidate += 1) {
    const validationError = stepValidationError(candidate)
    if (!validationError) continue
    step.value = candidate
    error.value = validationError
    return
  }
  saving.value = true
  error.value = null
  try {
    const habit = targetHabit.value as Habit | null
    const applyScopeValue = scopeSelectorVisible.value ? applyScope.value : 'future'
    const created = await reminderEditor.save(JSON.stringify([buildHabit(), applyScopeValue]), async (previous) => {
      const existing = previous ?? (isEditMode.value ? habit : null)
      return existing
        ? await habitsApi.updateHabitFromModal(existing.id, buildHabit(), { applyScope: applyScopeValue, original: existing })
        : await habitsApi.createFromModal(buildHabit())
    })
    if (isEditMode.value && habit) {
      toast.add({ title: 'Habit updated', color: 'success' })
    } else {
      const createdTitle = title.value.trim()
      let detailNavigationFailed = false
      mobileHabitDetailRequest.open(created.id)
      habitsManager.close()
      if (route.path !== '/app/habits') {
        try {
          await navigateTo(route.query.mobileShell === '1'
            ? { path: '/app/habits', query: { mobileShell: '1' } }
            : '/app/habits')
        } catch {
          console.error('[Habits] created_habit_navigation_failed')
          detailNavigationFailed = true
        }
      }
      toast.add(detailNavigationFailed
        ? { title: 'Habit created', description: 'Open Habits to view it.', color: 'warning' }
        : { title: 'Habit created', description: `${createdTitle} is ready to track.`, color: 'success' })
      await nextTick()
      await new Promise<void>(resolve => requestAnimationFrame(() => resolve()))
    }
    reset()
    close()
  } catch (cause) {
    if (reminderEditor.savedHabit.value) {
      step.value = 4
      error.value = reminderEditor.error.value || 'The habit is saved. Your remaining changes are still here; retry without creating another habit.'
      return
    }
    const billingProblem = billingPaywall.handleMutationError(cause, {
      action: 'create_habit', onFree: suspendForManagement, onUnlocked: saveHabit
    })
    if (billingProblem) {
      error.value = billingProblem.message
      return
    }
    // The reason is in the response body: over HTTP/2 the error's own message carries no status text.
    const failure = cause as { status?: number, statusCode?: number, data?: { statusMessage?: string, message?: string, data?: { code?: string, archived?: boolean } } } | null
    const status = Number(failure?.status ?? failure?.statusCode ?? 0)
    const reason = failure?.data?.statusMessage || failure?.data?.message || ''
    const message = `${cause instanceof Error ? cause.message : String(cause ?? '')} ${reason}`
    const action = isEditMode.value ? 'update' : 'create'
    if (failure?.data?.data?.code === 'habit_title_taken' || /already exists|duplicate/i.test(message)) {
      step.value = 1
      error.value = takenTitleMessage(title.value.trim(), Boolean(failure?.data?.data?.archived))
    } else if (/start date.*first entry|start date.*existing entr/i.test(message)) {
      step.value = 4
      error.value = 'The start date must be on or before this habit\'s first entry.'
    } else if (!status) {
      error.value = `Could not reach the server to ${action} this habit. Check your connection and try again; your changes are still here.`
    } else if (status < 500 && reason) {
      error.value = `Could not ${action} this habit: ${reason}. Your changes are still here.`
    } else {
      error.value = `Could not ${action} this habit because of a server problem. Try again in a moment; your changes are still here.`
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <MobileFullscreenSurface
    v-model:open="flowOpen"
    layer="raised"
    :title="isEditMode ? 'Edit habit' : 'New habit'"
    :description="isEditMode ? 'Review and update this habit step by step' : 'Set up this habit step by step'"
    :native-back="handleNativeBack"
  >
    <template #header>
      <div class="mobile-habit-wizard-header mobile-surface-boundary-bottom">
        <nav
          class="mobile-habit-wizard-progress"
          aria-label="Habit setup steps"
        >
          <template v-for="item in steps" :key="item">
            <span v-if="item > 1" class="mobile-habit-wizard-progress-line" :data-complete="item <= step" />
            <button
              type="button"
              class="mobile-habit-wizard-progress-dot"
              :data-state="item < step ? 'complete' : item === step ? 'current' : 'future'"
              :aria-label="`Go to step ${item} of 5`"
              :aria-current="item === step ? 'step' : undefined"
              :disabled="saving"
              @click="goToStep(item)"
            >
              {{ item }}
            </button>
          </template>
        </nav>
        <UButton class="mobile-icon-button mobile-icon-button--close" color="error" variant="soft" square icon="i-lucide-x" aria-label="Close habit setup" :disabled="saving" @click="requestClose" />
      </div>
    </template>

    <div
      class="mobile-habit-wizard-body touch-pan-y"
      :class="stepSwipeActive ? 'transition-none' : 'transition-[transform,opacity] duration-150 ease-out motion-reduce:transition-none'"
      :style="stepSwipeOffset ? { transform: `translateX(${stepSwipeOffset}px)`, opacity: `${1 - Math.abs(stepSwipeOffset) / 240}` } : undefined"
      @pointerdown="startStepSwipe"
      @pointermove="moveStepSwipe"
      @pointerup="finishStepSwipe"
      @pointercancel="finishStepSwipe()"
      @lostpointercapture="finishStepSwipe()"
      @click.capture="suppressClickAfterSwipe"
    >
      <section v-if="step === 1" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><h2>Name your habit</h2><p>Give a short name, for reference.</p><hr class="mobile-habit-wizard-divider" aria-hidden="true"></div>
        <div class="mobile-habit-form-card">
          <UFormField label="Habit name" required :error="error ?? titleConflictMessage ?? undefined">
            <UInput v-model="title" maxlength="60" size="lg" class="w-full" placeholder="Drink water" @input="error = null" />
          </UFormField>
          <UFormField label="Description">
            <UTextarea v-model="description" size="lg" :rows="3" maxlength="240" class="w-full" placeholder="Optional notes…" />
          </UFormField>
        </div>
      </section>

      <section v-else-if="step === 2" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><h2>How will you track it?</h2><p>Choose whether you will check it off or enter a number.</p><hr class="mobile-habit-wizard-divider" aria-hidden="true"></div>
        <button type="button" class="mobile-habit-method" :data-selected="trackingMode === 'boolean'" @click="trackingMode = 'boolean'">
          <span><UIcon name="i-lucide-square-check-big" class="size-5" /></span><div><strong>Check it off</strong><p>Tap when you do it. You can count repeats too.</p></div>
        </button>
        <button type="button" class="mobile-habit-method" :data-selected="trackingMode === 'measured'" @click="trackingMode = 'measured'">
          <span><UIcon name="i-lucide-ruler" class="size-5" /></span><div><strong>Track a number</strong><p>Enter time, steps, distance, or another amount.</p></div>
        </button>
      </section>

      <section v-else-if="step === 3" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><h2>{{ trackingMode === 'boolean' ? 'How often?' : 'What is the goal?' }}</h2><p>{{ trackingMode === 'boolean' ? 'Choose one daily outcome or count toward a schedule.' : 'Choose what to measure and the target.' }}</p><hr class="mobile-habit-wizard-divider" aria-hidden="true"></div>
        <template v-if="trackingMode === 'boolean'">
          <section class="mobile-habit-form-card">
            <div class="mobile-habit-daily-mode">
              <div>
                <strong>{{ oncePerDayToggleCopy.title }}</strong>
                <p>{{ oncePerDayToggleCopy.description }}</p>
                <p class="mobile-habit-daily-mode-example">{{ oncePerDayToggleCopy.example }}</p>
              </div>
              <USwitch v-model="oncePerDay" aria-label="Use one check per day" />
            </div>
            <div class="mobile-habit-inline-fields mobile-habit-inline-fields--flat">
              <USelect
                v-model="direction"
                :items="booleanDirectionOptions"
                value-key="value"
                label-key="label"
                :content="mobileSelectContent"
                class="mobile-habit-direction-select"
                aria-label="Goal direction"
              />
              <template v-if="isDailyOncePerDay">
                <span>this habit every</span>
              </template>
              <template v-else>
                <UInput v-model.number="booleanCount" type="number" min="1" max="100" inputmode="numeric" aria-label="Times" />
                <span>{{ booleanCount === 1 ? 'time' : 'times' }} every</span>
              </template>
              <span class="mobile-habit-inline-schedule-group">
                <UInput v-model.number="booleanInterval" type="number" min="1" max="365" inputmode="numeric" aria-label="Interval" />
                <USelect v-model="booleanUnit" :items="cadenceUnits" value-key="value" label-key="label" :content="mobileSelectContent" aria-label="Period" />
              </span>
            </div>
          </section>
        </template>
        <template v-else>
          <div class="mobile-habit-measure-panel">
            <section class="mobile-habit-measure-section">
              <div class="mobile-habit-measure-heading">
                <strong>Measure</strong>
                <p>Choose the kind of progress you will enter.</p>
              </div>
              <USelect v-model="measurementCategory" :items="measurementCategories" value-key="value" label-key="label" :content="mobileSelectContent" class="mobile-habit-measure-field mobile-habit-measure-select" aria-label="What will you measure?" />
              <USelect
                v-if="measurementCategory === 'count'"
                v-model="quantityPreset"
                :items="quantityPresetOptions"
                value-key="value"
                label-key="label"
                :content="mobileSelectContent"
                class="mobile-habit-measure-field mobile-habit-measure-select"
                aria-label="Quantity type"
              />
            </section>

            <section class="mobile-habit-measure-section">
              <div class="mobile-habit-measure-heading">
                <strong>Target</strong>
                <p>The level to aim for or limit to.</p>
              </div>
              <UFormField v-if="measurementCategory === 'time'" label="Time format" class="mobile-habit-measure-field">
                <USelect v-model="timeFormat" :items="timeFormats" value-key="value" label-key="label" :content="mobileSelectContent" class="mobile-habit-measure-select w-full" />
              </UFormField>

              <div class="mobile-habit-target-sentence">
                <USelect
                  v-model="direction"
                  :items="directionOptions"
                  value-key="value"
                  label-key="label"
                  :content="mobileSelectContent"
                  class="mobile-habit-measure-select w-auto min-w-0"
                  :ui="{ item: 'items-center' }"
                  aria-label="Goal direction"
                />
                <template v-if="measurementCategory === 'time'">
                  <TimePartsInput v-if="usesTimeParts" v-model="timeParts" :format="timeFormat" align="center" block />
                  <template v-else>
                    <UInput v-model.number="goalValue" type="number" min="0.01" inputmode="decimal" :aria-label="`Goal value in ${timeUnitLabel}`" class="mobile-habit-compact-input" :ui="{ base: 'mobile-habit-goal-input' }" />
                    <span class="mobile-habit-goal-unit" aria-hidden="true">{{ timeUnitLabel }}</span>
                  </template>
                </template>
                <template v-else-if="measurementCategory === 'count'">
                  <UInput v-model.number="goalValue" type="number" min="0.01" :max="1000000000" inputmode="decimal" aria-label="Target amount" class="mobile-habit-compact-input" :ui="{ base: 'mobile-habit-goal-input' }" />
                  <span class="mobile-habit-goal-unit">{{ measuredGoalUnit || 'items' }}</span>
                </template>
                <template v-else>
                  <UInput v-model.number="goalValue" type="number" min="0.01" inputmode="decimal" aria-label="Target amount" class="mobile-habit-compact-input" :ui="{ base: 'mobile-habit-goal-input' }" />
                  <USelect v-model="goalUnit" :items="measurementUnitOptions" value-key="value" label-key="label" :content="mobileSelectContent" class="mobile-habit-measure-select w-auto min-w-0" aria-label="Unit" />
                </template>
              </div>

              <div v-if="measurementCategory === 'count' && quantityPreset === 'custom'" class="mobile-habit-label-fields grid grid-cols-2 gap-4">
                <UFormField><UInput v-model="countLabelSingular" maxlength="40" placeholder="item" aria-label="One item" /></UFormField>
                <UFormField><UInput v-model="countLabelPlural" maxlength="40" placeholder="items" aria-label="More than one" /></UFormField>
              </div>
            </section>

            <section class="mobile-habit-measure-section">
              <div class="mobile-habit-measure-heading">
                <strong>Repeat target</strong>
                <p>When the target starts again.</p>
              </div>
              <div class="mobile-habit-schedule-fields">
                <span>Every</span>
                <UInput v-model.number="cadenceInterval" type="number" min="1" max="365" inputmode="numeric" aria-label="Repeat target interval" class="mobile-habit-compact-input" />
                <USelect v-model="cadenceUnit" :items="cadenceUnits" value-key="value" label-key="label" :content="mobileSelectContent" class="mobile-habit-measure-select w-auto min-w-0" aria-label="Repeat target period" />
              </div>
            </section>
          </div>
        </template>
        <div class="mobile-habit-form-card">
          <UFormField label="If you do not log">
            <MobileSegmentedControl
              v-model="missedEntryMode"
              :items="[
                { label: 'Leave it neutral/unmarked', value: 'neutral' },
                { label: 'Count as not done', value: 'not-done' }
              ]"
              aria-label="Missed entry behavior"
              block
              compact
            />
          </UFormField>
        </div>
        <div v-if="scopeSelectorVisible" class="mobile-habit-form-card">
          <UFormField label="Which entries should use the new goal?">
            <MobileSegmentedControl
              v-model="applyScope"
              :items="[
                { label: 'From today', value: 'future' },
                { label: 'All entries', value: 'history' }
              ]"
              aria-label="Goal change scope"
              block
            />
          </UFormField>
        </div>
        <MobileErrorState v-if="error" title="Check this step" :message="error" />
      </section>

      <section v-else-if="step === 4" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><h2>When does it start?</h2><hr class="mobile-habit-wizard-divider" aria-hidden="true"></div>
        <div class="mobile-habit-form-card">
          <div class="mobile-habit-date-fields">
            <UFormField label="Start date">
              <DatePopoverPicker
                v-model="startDate"
                :week-starts-on="weekStartsOn"
                size="sm"
                aria-label="Select start date"
              />
            </UFormField>
            <UFormField label="End date">
              <DatePopoverPicker
                v-model="endDate"
                :week-starts-on="weekStartsOn"
                size="sm"
                :min="startDate || undefined"
                placeholder="Never"
                aria-label="Select end date (optional)"
              />
            </UFormField>
          </div>
        </div>
        <div class="py-2">
          <hr class="border-t border-[var(--mobile-surface-boundary)]" aria-hidden="true" />
        </div>
        <div class="mobile-habit-form-card">
          <HabitReminderControl :editor="reminderEditor" :disabled="saving" />
        </div>
        <MobileErrorState v-if="error" title="Check this step" :message="error" />
      </section>

      <section v-else class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><h2>Almost done!</h2><p>Check the details before {{ isEditMode ? 'saving your changes' : 'creating it' }}.</p><hr class="mobile-habit-wizard-divider" aria-hidden="true"></div>
        <div class="mobile-habit-review">
          <div class="mobile-habit-review__identity">
            <div class="min-w-0">
              <h3>{{ title }}</h3>
              <p v-if="description">{{ description }}</p>
            </div>
          </div>
          <dl class="mobile-habit-review__details">
            <div class="mobile-habit-review__row"><dt>Goal</dt><dd>{{ trackingSummary }}</dd></div>
            <div v-if="scopeSelectorVisible" class="mobile-habit-review__row"><dt>Goal applies</dt><dd>{{ applyScope === 'history' ? 'All entries' : 'From today' }}</dd></div>
            <div class="mobile-habit-review__row"><dt>Dates</dt><dd>{{ reviewSchedule }}</dd></div>
            <div class="mobile-habit-review__row">
              <dt>Reminder</dt>
              <dd>
                <template v-for="(segment, index) in reminderEditor.summarySegments.value" :key="index">
                  <span v-if="index" aria-hidden="true" class="px-2 text-muted select-none">·</span>
                  <span>{{ segment }}</span>
                </template>
              </dd>
            </div>
          </dl>
        </div>
        <MobileErrorState v-if="error" title="Habit not saved" :message="error" />
      </section>
    </div>

    <template #footer>
      <div class="flex min-h-11 items-center gap-3">
        <UButton color="neutral" variant="soft" size="md" square icon="i-lucide-chevron-left" aria-label="Previous step" class="grid size-11 min-h-11 min-w-11 shrink-0 place-items-center !gap-0 !p-0 rounded-full" :ui="{ leadingIcon: 'size-[18px] m-0' }" :disabled="step === 1 || saving" @click="back" />
        <div v-if="step < 5" class="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2">
          <UButton v-if="isEditMode" color="neutral" variant="soft" size="md" label="Review changes" class="min-h-11 justify-center rounded-full px-4" :disabled="saving" @click="goToStep(5)" />
          <UButton color="primary" variant="solid" size="md" trailing-icon="i-lucide-chevron-right" label="Next" class="h-11 min-h-11 min-w-[7.5rem] justify-center rounded-full px-5 font-bold" :disabled="saving" @click="next" />
        </div>
        <UButton v-else color="primary" variant="solid" size="md" icon="i-lucide-check" :label="isEditMode ? 'Save changes' : 'Create habit'" class="ml-auto h-11 min-h-11 min-w-[9rem] justify-center rounded-full px-5 font-bold" :loading="saving" @click="saveHabit" />
      </div>
    </template>
  </MobileFullscreenSurface>

  <MobileConfirmDialog
    v-model:open="discardOpen"
    :title="isEditMode ? 'Discard changes?' : 'Discard this habit?'"
    :description="reminderEditor.savedHabit.value ? 'The habit is already saved. Only your remaining unsaved changes will be discarded.' : isEditMode ? 'Your changes will not be saved.' : 'Your unfinished habit will not be saved.'"
    confirm-label="Discard"
    @confirm="discard"
  />
</template>

<style scoped>
.mobile-habit-wizard-body { container-type: inline-size; }
@container (max-width: 20rem) {
  .mobile-habit-date-fields,
  .mobile-habit-label-fields { grid-template-columns: minmax(0, 1fr); }
}
</style>

<style scoped src="./mobile-habit-create-flow.css"></style>
