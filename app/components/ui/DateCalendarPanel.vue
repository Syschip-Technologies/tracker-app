<!--
  Invariants:
  Shared calendar for every date picker. Current-month future dates stay selectable unless the field has a real maximum and render dimmed (quieter than current-month dates, clearer than adjacent-month dates); selection overrides the dimming.
  The month grid spells out full month names; compact mobile triggers may abbreviate. Fixed weeks and a fixed viewport-bounded mobile width keep the open popover from resizing or flipping; compact control density on mobile.
-->
<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'

type CalendarDay = { year: number, month: number, day: number }

const props = withDefaults(defineProps<{
  modelValue?: string
  initialDate?: string
  min?: string
  max?: string
  weekStartsOn?: number
  size?: 'sm' | 'md'
  precision?: 'day' | 'month'
  showTodayShortcut?: boolean
  today?: string
}>(), {
  modelValue: '',
  initialDate: '',
  min: undefined,
  max: undefined,
  weekStartsOn: 1,
  size: 'md',
  precision: 'day',
  showTodayShortcut: false,
  today: ''
})

const emit = defineEmits<{
  'update:modelValue': [value: string]
}>()

const { useMobileShell } = useMobileShellRuntime()
const { collisionPadding } = useMobileFloatingContent({ mobile: useMobileShell })

const parseIsoDate = (value: string | null | undefined) => {
  if (!value) return null
  const [year = 0, month = 0, day = 0] = value.split('-').map(Number)
  if (!Number.isInteger(year) || !Number.isInteger(month) || !Number.isInteger(day)) return null
  if (year < 1 || month < 1 || month > 12 || day < 1 || day > 31) return null
  try {
    return new CalendarDate(year, month, day)
  } catch {
    return null
  }
}

const parseCalendarValue = (value: string | null | undefined) => (
  /^\d{4}-\d{2}$/.test(value ?? '') ? parseIsoDate(`${value}-01`) : parseIsoDate(value)
)

const toIsoDate = (value: CalendarDay) => [value.year, value.month, value.day]
  .map((part, index) => String(part).padStart(index === 0 ? 4 : 2, '0'))
  .join('-')

const calendarMax = computed<any>(() => parseIsoDate(props.max) ?? undefined)
const calendarMin = computed<any>(() => parseIsoDate(props.min) ?? undefined)
const nowCalendarDate = computed(() => {
  const supplied = parseIsoDate(props.today)
  if (supplied) return supplied
  const date = new Date()
  return new CalendarDate(date.getFullYear(), date.getMonth() + 1, date.getDate())
})
const initialPlaceholder = () => (
  parseCalendarValue(props.modelValue)
  ?? parseCalendarValue(props.initialDate)
  ?? calendarMax.value
  ?? calendarMin.value
  ?? nowCalendarDate.value
)

const calendarPlaceholder = ref<any>(initialPlaceholder())
const calendarValue = computed<any>({
  get: () => parseCalendarValue(props.modelValue),
  set: (value) => {
    if (value) emit('update:modelValue', toIsoDate(value))
  }
})

const monthIndex = (date: CalendarDay) => date.year * 12 + date.month - 1
const minimumMonth = computed(() => calendarMin.value ? monthIndex(calendarMin.value) : 1900 * 12)
const maximumYear = computed(() => calendarMax.value?.year ?? Math.max(
  nowCalendarDate.value.year,
  calendarPlaceholder.value.year,
  parseCalendarValue(props.modelValue)?.year ?? 0,
  parseCalendarValue(props.initialDate)?.year ?? 0
))
const maximumMonth = computed(() => calendarMax.value
  ? monthIndex(calendarMax.value)
  : maximumYear.value * 12 + 11)
const currentMonthIndex = computed(() => monthIndex(calendarPlaceholder.value))
const canStepMonth = (delta: -1 | 1) => {
  const target = currentMonthIndex.value + delta
  return target >= minimumMonth.value && target <= maximumMonth.value
}
const canStepYear = (delta: -1 | 1) => {
  const targetYear = calendarPlaceholder.value.year + delta
  const minimumYear = calendarMin.value?.year ?? 1900
  return targetYear >= minimumYear && targetYear <= maximumYear.value
}

const stepCalendarMonth = (delta: -1 | 1) => {
  if (!canStepMonth(delta)) return
  calendarPlaceholder.value = delta === 1
    ? calendarPlaceholder.value.add({ months: 1 })
    : calendarPlaceholder.value.subtract({ months: 1 })
}
const stepCalendarYear = (delta: -1 | 1) => {
  if (!canStepYear(delta)) return
  const year = calendarPlaceholder.value.year + delta
  const minimumMonthForYear = year === calendarMin.value?.year ? calendarMin.value.month : 1
  const maximumMonthForYear = year === calendarMax.value?.year ? calendarMax.value.month : 12
  const month = Math.min(Math.max(calendarPlaceholder.value.month, minimumMonthForYear), maximumMonthForYear)
  calendarPlaceholder.value = new CalendarDate(year, month, 1)
}

const monthItems = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'
].map((label, index) => ({ label, value: index + 1 }))
const selectableMonthItems = computed(() => monthItems.map(item => ({
  ...item,
  disabled: monthIndex({ year: calendarPlaceholder.value.year, month: item.value, day: 1 }) < minimumMonth.value
    || monthIndex({ year: calendarPlaceholder.value.year, month: item.value, day: 1 }) > maximumMonth.value
})))
const compactMonthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const
const yearItems = computed(() => {
  const minimumYear = calendarMin.value?.year ?? 1900
  return Array.from({ length: maximumYear.value - minimumYear + 1 }, (_, index) => ({
    label: String(maximumYear.value - index),
    value: maximumYear.value - index
  }))
})

const { sizerText: monthSizerText, labelForModelValue: monthLabelForModelValue } = useSelectWidestTrigger(monthItems)
const { sizerText: yearSizerText, labelForModelValue: yearLabelForModelValue } = useSelectWidestTrigger(yearItems)
// Existing dates can be outside today's allowed range (for example, generated story dates).
// Keep showing that year in the trigger without adding it to the selectable options.
const yearTriggerLabel = (value: unknown) => yearLabelForModelValue(value) || String(calendarPlaceholder.value.year)
const monthTriggerLabel = (modelValue: unknown) => {
  const fullLabel = monthLabelForModelValue(modelValue)
  if (!useMobileShell.value) return fullLabel
  return compactMonthLabels[Number(modelValue) - 1] ?? fullLabel
}
const monthTriggerSizerText = computed(() => useMobileShell.value ? 'Sep' : monthSizerText.value)

const calendarMonthModel = computed<number>({
  get: () => calendarPlaceholder.value.month,
  set: (month) => {
    if (!Number.isInteger(month) || month < 1 || month > 12) return
    const candidate = new CalendarDate(calendarPlaceholder.value.year, month, 1)
    const index = monthIndex(candidate)
    if (index < minimumMonth.value || index > maximumMonth.value) return
    calendarPlaceholder.value = candidate
  }
})
const calendarYearModel = computed<number | undefined>({
  // An out-of-range existing date is shown in the trigger, but is not a selected menu option.
  get: () => {
    const year = calendarPlaceholder.value.year
    const minimumYear = calendarMin.value?.year ?? 1900
    return year >= minimumYear && year <= maximumYear.value ? year : undefined
  },
  set: (year) => {
    if (typeof year !== 'number' || !Number.isInteger(year)) return
    const minimumYear = calendarMin.value?.year ?? 1900
    if (year < minimumYear || year > maximumYear.value) return
    const month = Math.min(
      calendarPlaceholder.value.month,
      year === calendarMax.value?.year ? calendarMax.value.month : 12
    )
    calendarPlaceholder.value = new CalendarDate(year, month, 1)
  }
})

const weekStartsOn = computed<0 | 1 | 2 | 3 | 4 | 5 | 6>(() => {
  const value = Math.trunc(Number(props.weekStartsOn))
  return Math.min(6, Math.max(0, Number.isFinite(value) ? value : 1)) as 0 | 1 | 2 | 3 | 4 | 5 | 6
})
const isCurrentMonthFutureDay = (day: CalendarDay) => {
  const today = nowCalendarDate.value
  return calendarPlaceholder.value.year === today.year
    && calendarPlaceholder.value.month === today.month
    && day.year === today.year
    && day.month === today.month
    && day.day > today.day
}
const isSelectedDay = (day: CalendarDay) => toIsoDate(day) === props.modelValue
const todayDateKey = computed(() => toIsoDate(nowCalendarDate.value))
const selectedMonthKey = computed(() => props.modelValue.slice(0, 7))
const monthKey = (year: number, month: number) => `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
const chooseMonth = (month: number) => {
  const item = selectableMonthItems.value.find(candidate => candidate.value === month)
  if (!item || item.disabled) return
  emit('update:modelValue', monthKey(calendarPlaceholder.value.year, month))
}
const canChooseToday = computed(() => (
  (!props.min || todayDateKey.value >= props.min)
  && (!props.max || todayDateKey.value <= props.max)
))
const chooseToday = () => emit('update:modelValue', props.precision === 'month' ? todayDateKey.value.slice(0, 7) : todayDateKey.value)

const selectSize = computed<'xs' | 'sm' | 'md'>(() => useMobileShell.value ? 'xs' : props.size)
const selectContent = computed(() => ({
  side: 'bottom' as const,
  sideOffset: 6,
  collisionPadding: collisionPadding.value
}))
const selectUi = computed(() => ({
  content: 'z-[140] min-w-fit max-w-[calc(100vw-24px)]',
  value: `${useMobileShell.value ? 'whitespace-nowrap text-xs' : 'truncate'} pointer-events-none text-left`,
  placeholder: `${useMobileShell.value ? 'whitespace-nowrap text-xs' : 'truncate'} text-dimmed text-left`
}))
</script>

<template>
  <div :class="useMobileShell ? 'w-[min(calc(100vw-24px),18rem)] pb-1' : 'w-fit'">
    <div v-if="props.precision === 'day'" :class="useMobileShell ? 'flex items-center gap-1.5 px-1.5 pt-1.5' : 'flex items-center gap-2 p-2 pb-0'">
      <div class="flex shrink-0 items-center gap-1">
        <UButton icon="i-lucide-chevrons-left" color="neutral" variant="ghost" size="xs" aria-label="Previous year" :disabled="!canStepYear(-1)" @click="stepCalendarYear(-1)" />
        <UButton icon="i-lucide-chevron-left" color="neutral" variant="ghost" size="xs" aria-label="Previous month" :disabled="!canStepMonth(-1)" @click="stepCalendarMonth(-1)" />
      </div>

      <div class="flex min-w-0 flex-1 items-center justify-center gap-1.5">
        <USelect v-model="calendarMonthModel" :items="selectableMonthItems" :size="selectSize" :content="selectContent" class="w-fit min-w-0 shrink-0 font-medium" :ui="selectUi">
          <template #default="{ modelValue: value, ui }">
            <SelectWidestTrigger :model-value="value" :ui="ui" placeholder="" :label="monthTriggerLabel(value)" :sizer-text="monthTriggerSizerText" />
          </template>
        </USelect>
        <USelect v-model="calendarYearModel" :items="yearItems" :size="selectSize" :content="selectContent" class="w-fit min-w-0 shrink-0 font-medium" :ui="selectUi">
          <template #default="{ ui }">
            <SelectWidestTrigger :model-value="calendarPlaceholder.year" :ui="ui" placeholder="" :label="yearTriggerLabel(calendarPlaceholder.year)" :sizer-text="yearSizerText" />
          </template>
        </USelect>
      </div>

      <div class="flex shrink-0 items-center gap-1">
        <UButton icon="i-lucide-chevron-right" color="neutral" variant="ghost" size="xs" aria-label="Next month" :disabled="!canStepMonth(1)" @click="stepCalendarMonth(1)" />
        <UButton icon="i-lucide-chevrons-right" color="neutral" variant="ghost" size="xs" aria-label="Next year" :disabled="!canStepYear(1)" @click="stepCalendarYear(1)" />
      </div>
    </div>

    <div v-else :class="useMobileShell ? 'flex items-center justify-between gap-2 px-1.5 pt-1.5' : 'flex items-center justify-between gap-2 p-2 pb-0'">
      <UButton icon="i-lucide-chevron-left" color="neutral" variant="ghost" size="xs" aria-label="Previous year" :disabled="!canStepYear(-1)" @click="stepCalendarYear(-1)" />
      <USelect v-model="calendarYearModel" :items="yearItems" :size="selectSize" :content="selectContent" class="w-fit min-w-0 font-medium" :ui="selectUi">
        <template #default="{ ui }">
          <SelectWidestTrigger :model-value="calendarPlaceholder.year" :ui="ui" placeholder="" :label="yearTriggerLabel(calendarPlaceholder.year)" :sizer-text="yearSizerText" />
        </template>
      </USelect>
      <UButton icon="i-lucide-chevron-right" color="neutral" variant="ghost" size="xs" aria-label="Next year" :disabled="!canStepYear(1)" @click="stepCalendarYear(1)" />
    </div>

    <UCalendar
      v-if="props.precision === 'day'"
      v-model="calendarValue"
      v-model:placeholder="calendarPlaceholder"
      :min-value="calendarMin"
      :max-value="calendarMax"
      :month-controls="false"
      :year-controls="false"
      fixed-weeks
      :size="useMobileShell ? 'xs' : props.size"
      :week-starts-on="weekStartsOn"
      :ui="{ header: 'hidden', cellTrigger: 'data-[outside-view]:opacity-15' }"
      :class="useMobileShell ? 'p-1 pt-0.5' : 'p-2 pt-1'"
    >
      <template #day="{ day }">
        <span
          class="flex size-full items-center justify-center rounded-full"
          :class="isCurrentMonthFutureDay(day) && !isSelectedDay(day) ? 'text-dimmed' : undefined"
        >
          {{ day.day }}
        </span>
      </template>
    </UCalendar>

    <div v-else class="grid grid-cols-2 gap-1 p-2 sm:grid-cols-3">
      <UButton
        v-for="month in selectableMonthItems"
        :key="month.value"
        :label="month.label"
        :color="selectedMonthKey === monthKey(calendarPlaceholder.year, month.value) ? 'primary' : 'neutral'"
        :variant="selectedMonthKey === monthKey(calendarPlaceholder.year, month.value) ? 'solid' : 'ghost'"
        :disabled="month.disabled"
        :aria-pressed="selectedMonthKey === monthKey(calendarPlaceholder.year, month.value)"
        :size="useMobileShell ? 'xs' : 'sm'"
        class="justify-center rounded-md text-center"
        :class="useMobileShell ? 'min-h-11' : 'min-h-9'"
        @click="chooseMonth(month.value)"
      />
    </div>

    <div v-if="props.showTodayShortcut && canChooseToday" class="flex justify-end px-2 pb-1">
      <UButton
        label="Today"
        icon="i-lucide-calendar-check"
        color="neutral"
        variant="ghost"
        size="xs"
        class="rounded-full"
        @click="chooseToday"
      />
    </div>
  </div>
</template>
