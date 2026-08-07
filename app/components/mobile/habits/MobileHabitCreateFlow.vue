<script setup lang="ts">
import type { ModalHabit } from '~/composables/useHabitsApi'

const { isOpen, mode, close } = useAddHabit()
const habitsApi = useHabitsApi()
const today = useTodayKeyState()
const toast = useToast()

const createOpen = computed({
  get: () => isOpen.value && mode.value === 'create',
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
const measurementCategory = ref<'count' | 'time' | 'distance' | 'volume' | 'weight' | 'energy' | 'money'>('count')
const goalValue = ref(1)
const goalUnit = ref('times')
const cadenceInterval = ref(1)
const cadenceUnit = ref<'day' | 'week' | 'month'>('day')
const missedEntryMode = ref<'neutral' | 'not-done'>('neutral')
const startDate = ref(today.value)
const endDate = ref('')
const saving = ref(false)
const error = ref<string | null>(null)
const discardOpen = ref(false)

const steps = Array.from({ length: 5 }, (_, index) => index + 1)
const measurementCategories = [
  { label: 'Count', value: 'count' },
  { label: 'Time', value: 'time' },
  { label: 'Distance', value: 'distance' },
  { label: 'Volume', value: 'volume' },
  { label: 'Weight', value: 'weight' },
  { label: 'Energy', value: 'energy' },
  { label: 'Money', value: 'money' }
]
const cadenceUnits = [
  { label: 'day', value: 'day' },
  { label: 'week', value: 'week' },
  { label: 'month', value: 'month' }
]

const isDirty = computed(() => title.value.trim() !== '' || description.value.trim() !== '' || step.value > 1)
const unitLabel = computed(() => cadenceInterval.value === 1 ? cadenceUnit.value : `${cadenceUnit.value}s`)
const measuredGoalUnit = computed(() => goalValue.value === 1 && goalUnit.value.trim().toLowerCase() === 'times' ? 'time' : goalUnit.value)
const trackingSummary = computed(() => {
  if (trackingMode.value === 'boolean') {
    return `${direction.value === 'at-most' ? 'Avoid' : 'Do'} ${booleanCount.value} ${booleanCount.value === 1 ? 'time' : 'times'} every ${booleanInterval.value} ${booleanInterval.value === 1 ? booleanUnit.value : `${booleanUnit.value}s`}`
  }
  return `${direction.value === 'at-most' ? 'At most' : 'At least'} ${goalValue.value} ${measuredGoalUnit.value || measurementCategory.value} every ${cadenceInterval.value} ${unitLabel.value}`
})

function reset() {
  step.value = 1
  title.value = ''
  description.value = ''
  trackingMode.value = 'boolean'
  direction.value = 'at-least'
  booleanCount.value = 1
  booleanInterval.value = 1
  booleanUnit.value = 'day'
  oncePerDay.value = true
  measurementCategory.value = 'count'
  goalValue.value = 1
  goalUnit.value = 'times'
  cadenceInterval.value = 1
  cadenceUnit.value = 'day'
  missedEntryMode.value = 'neutral'
  startDate.value = today.value
  endDate.value = ''
  error.value = null
  saving.value = false
}

watch(() => createOpen.value, (open) => {
  if (open) reset()
})

watch(measurementCategory, (category) => {
  const defaults: Record<string, string> = {
    count: 'times', time: 'min', distance: 'km', volume: 'ml', weight: 'kg', energy: 'kcal', money: '$'
  }
  goalUnit.value = defaults[category] ?? ''
})

function requestClose() {
  if (saving.value) return
  if (isDirty.value) {
    discardOpen.value = true
    return
  }
  close()
}

function discard() {
  discardOpen.value = false
  reset()
  close()
}

function validateCurrentStep() {
  error.value = null
  if (step.value === 1 && !title.value.trim()) error.value = 'Give this habit a name.'
  if (step.value === 3 && trackingMode.value === 'boolean' && (booleanCount.value < 1 || booleanInterval.value < 1)) error.value = 'Frequency must be at least 1.'
  if (step.value === 3 && trackingMode.value === 'measured' && (goalValue.value <= 0 || cadenceInterval.value < 1)) error.value = 'Set a goal greater than zero.'
  if (step.value === 4 && endDate.value && endDate.value < startDate.value) error.value = 'End date must be after the start date.'
  return !error.value
}

function next() {
  if (!validateCurrentStep()) return
  step.value = Math.min(5, step.value + 1)
}

function back() {
  error.value = null
  step.value = Math.max(1, step.value - 1)
}

function buildHabit(): ModalHabit {
  const measurement = measurementCategory.value === 'count'
    ? {
        category: 'count',
        count: { amount: goalValue.value, labels: { singular: goalUnit.value || 'time', plural: goalUnit.value || 'times' } },
        cadence: { interval: cadenceInterval.value, unit: cadenceUnit.value }
      }
    : measurementCategory.value === 'time'
      ? {
          category: 'time',
          format: goalUnit.value === 'hr' ? 'hours' : 'minutes',
          goal: { direction: direction.value, value: goalValue.value, unit: goalUnit.value || 'min' },
          unit: goalUnit.value || 'min',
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

async function createHabit() {
  if (!validateCurrentStep() || saving.value) return
  saving.value = true
  error.value = null
  try {
    await habitsApi.createFromModal(buildHabit())
    toast.add({ title: 'Habit created', description: `${title.value.trim()} is ready to track.`, color: 'success' })
    reset()
    close()
  } catch (cause) {
    const message = cause instanceof Error ? cause.message : String(cause ?? '')
    if (/already exists|duplicate/i.test(message)) {
      step.value = 1
      error.value = 'A habit with this name already exists.'
    } else {
      error.value = 'Could not create this habit. Your draft is still here.'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <MobileFullscreenModal v-model:open="createOpen" title="New Habit" description="Create a habit in five short steps" :dismissible="false">
    <template #header>
      <div class="mobile-habit-wizard-header">
        <UButton class="size-11 justify-center" color="neutral" variant="ghost" size="sm" square icon="i-lucide-x" aria-label="Close" :disabled="saving" @click="requestClose" />
        <div
          class="mobile-habit-wizard-progress"
          role="progressbar"
          :aria-valuenow="step"
          aria-valuemin="1"
          aria-valuemax="5"
          :aria-label="`Step ${step} of 5`"
        >
          <template v-for="item in steps" :key="item">
            <span v-if="item > 1" class="mobile-habit-wizard-progress-line" :data-complete="item <= step" />
            <span class="mobile-habit-wizard-progress-dot" :data-state="item < step ? 'complete' : item === step ? 'current' : 'future'">
              <UIcon v-if="item < step" name="i-lucide-check" class="size-2.5" />
            </span>
          </template>
        </div>
        <span class="mobile-habit-wizard-count">{{ step }} / 5</span>
      </div>
    </template>

    <div class="mobile-habit-wizard-body">
      <section v-if="step === 1" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><span>Start with the action</span><h2>What’s the habit?</h2><p>Give it a short, specific name you’ll recognize at a glance.</p></div>
        <UFormField label="Habit name" required :error="error">
          <UInput v-model="title" autofocus maxlength="60" size="xl" class="w-full" placeholder="Drink Water" @input="error = null" />
        </UFormField>
        <UFormField label="Description" hint="Optional">
          <UTextarea v-model="description" :rows="3" maxlength="240" class="w-full" placeholder="A cue, intention, or useful detail…" />
        </UFormField>
      </section>

      <section v-else-if="step === 2" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><span>Choose the interaction</span><h2>How do you want to track it?</h2><p>Pick the form that matches what actually happens.</p></div>
        <button type="button" class="mobile-habit-method" :data-selected="trackingMode === 'boolean'" @click="trackingMode = 'boolean'">
          <span><UIcon name="i-lucide-square-check-big" class="size-5" /></span><div><strong>Check it off</strong><p>Simple done or not done.</p></div><UIcon v-if="trackingMode === 'boolean'" name="i-lucide-check" class="size-4" />
        </button>
        <button type="button" class="mobile-habit-method" :data-selected="trackingMode === 'measured'" @click="trackingMode = 'measured'">
          <span><UIcon name="i-lucide-ruler" class="size-5" /></span><div><strong>Measure it</strong><p>Log a number, duration, distance, or amount.</p></div><UIcon v-if="trackingMode === 'measured'" name="i-lucide-check" class="size-4" />
        </button>
      </section>

      <section v-else-if="step === 3" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><span>Define success</span><h2>{{ trackingMode === 'boolean' ? 'How often?' : 'Set your goal' }}</h2><p>{{ title || 'This habit' }} — make the target clear and realistic.</p></div>
        <div class="mobile-habit-segmented">
          <UButton block color="neutral" :variant="direction === 'at-least' ? 'solid' : 'ghost'" @click="direction = 'at-least'">{{ trackingMode === 'boolean' ? 'Do' : 'At least' }}</UButton>
          <UButton block color="neutral" :variant="direction === 'at-most' ? 'solid' : 'ghost'" @click="direction = 'at-most'">{{ trackingMode === 'boolean' ? 'Avoid' : 'At most' }}</UButton>
        </div>
        <template v-if="trackingMode === 'boolean'">
          <div class="mobile-habit-inline-fields">
            <UInput v-model.number="booleanCount" type="number" min="1" max="100" inputmode="numeric" aria-label="Times" />
            <span>{{ booleanCount === 1 ? 'time' : 'times' }} every</span>
            <UInput v-model.number="booleanInterval" type="number" min="1" max="365" inputmode="numeric" aria-label="Interval" />
            <USelect v-model="booleanUnit" :items="cadenceUnits" value-key="value" label-key="label" aria-label="Period" />
          </div>
          <div class="mobile-habit-toggle-row"><div><strong>Mark once per day</strong><p>One tap satisfies the day.</p></div><USwitch v-model="oncePerDay" /></div>
        </template>
        <template v-else>
          <UFormField label="Measurement">
            <USelect v-model="measurementCategory" :items="measurementCategories" value-key="value" label-key="label" class="w-full" />
          </UFormField>
          <div class="mobile-habit-goal-control">
            <UButton color="neutral" variant="soft" square icon="i-lucide-minus" aria-label="Decrease goal" @click="goalValue = Math.max(1, goalValue - 1)" />
            <UInput v-model.number="goalValue" type="number" min="0.01" inputmode="decimal" aria-label="Goal value" />
            <UButton color="neutral" variant="soft" square icon="i-lucide-plus" aria-label="Increase goal" @click="goalValue += 1" />
          </div>
          <UFormField label="Unit"><UInput v-model="goalUnit" class="w-full" placeholder="glasses" /></UFormField>
          <div class="mobile-habit-inline-fields"><span>Every</span><UInput v-model.number="cadenceInterval" type="number" min="1" inputmode="numeric" aria-label="Cadence interval" /><USelect v-model="cadenceUnit" :items="cadenceUnits" value-key="value" label-key="label" aria-label="Cadence period" /></div>
        </template>
        <p v-if="error" class="mobile-habit-wizard-error">{{ error }}</p>
      </section>

      <section v-else-if="step === 4" class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><span>Choose sensible defaults</span><h2>A few last details</h2><p>These are ready to use—adjust only if you need to.</p></div>
        <UFormField label="Missed entries count as">
          <div class="mobile-habit-segmented">
            <UButton block color="neutral" :variant="missedEntryMode === 'neutral' ? 'solid' : 'ghost'" @click="missedEntryMode = 'neutral'">Neutral</UButton>
            <UButton block color="neutral" :variant="missedEntryMode === 'not-done' ? 'solid' : 'ghost'" @click="missedEntryMode = 'not-done'">Missed</UButton>
          </div>
        </UFormField>
        <div class="grid grid-cols-2 gap-3">
          <UFormField label="Start date"><UInput v-model="startDate" type="date" class="w-full" /></UFormField>
          <UFormField label="End date" hint="Optional"><UInput v-model="endDate" type="date" class="w-full" /></UFormField>
        </div>
        <p v-if="error" class="mobile-habit-wizard-error">{{ error }}</p>
      </section>

      <section v-else class="mobile-habit-wizard-step">
        <div class="mobile-habit-wizard-copy"><span>Review</span><h2>Ready to go</h2><p>Check the habit before creating it.</p></div>
        <div class="mobile-habit-review">
          <span><UIcon :name="trackingMode === 'boolean' ? 'i-lucide-square-check-big' : 'i-lucide-ruler'" class="size-6" /></span>
          <h3>{{ title }}</h3>
          <p v-if="description">{{ description }}</p>
          <ul><li><UIcon name="i-lucide-check" />{{ trackingSummary }}</li><li><UIcon name="i-lucide-check" />Missed days count as {{ missedEntryMode === 'neutral' ? 'neutral' : 'missed' }}</li><li><UIcon name="i-lucide-check" />Starts {{ startDate }}<template v-if="endDate">, ends {{ endDate }}</template></li></ul>
        </div>
        <p v-if="error" class="mobile-habit-wizard-error">{{ error }}</p>
      </section>
    </div>

    <template #footer>
      <div class="grid grid-cols-[44px_minmax(0,1fr)] gap-2">
        <UButton color="neutral" variant="ghost" square icon="i-lucide-chevron-left" aria-label="Previous step" :disabled="step === 1 || saving" @click="back" />
        <UButton v-if="step < 5" block color="primary" variant="solid" trailing-icon="i-lucide-chevron-right" label="Continue" class="min-h-11" @click="next" />
        <UButton v-else block color="primary" variant="solid" icon="i-lucide-check" label="Create Habit" class="min-h-11" :loading="saving" @click="createHabit" />
      </div>
    </template>
  </MobileFullscreenModal>

  <UModal v-model:open="discardOpen" title="Discard this habit?" description="Your unfinished habit will not be saved." :ui="{ content: 'max-w-[20rem] rounded-xl' }">
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" label="Keep editing" @click="discardOpen = false" />
        <UButton color="error" variant="solid" label="Discard" @click="discard" />
      </div>
    </template>
  </UModal>
</template>
