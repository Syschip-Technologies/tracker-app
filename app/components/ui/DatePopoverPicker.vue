<script setup lang="ts">
import { CalendarDate } from '@internationalized/date'

type PickerSize = 'sm' | 'md'
type PickerInputVariant = 'outline' | 'ghost'

const props = withDefaults(defineProps<{
  modelValue?: string
  id?: string
  min?: string
  max?: string
  placeholder?: string
  size?: PickerSize
  triggerSize?: PickerSize
  fitContent?: boolean
  triggerClass?: string
  inputClass?: string
  inputUiBaseClass?: string
  inputVariant?: PickerInputVariant
  overlayGapClass?: string
  overlayTextClass?: string
  weekStartsOn?: number
  invalid?: boolean
  disabled?: boolean
  ariaLabel?: string
}>(), {
  modelValue: '',
  min: undefined,
  max: undefined,
  placeholder: 'dd-mm-yyyy',
  size: 'md',
  triggerSize: undefined,
  fitContent: false,
  triggerClass: undefined,
  inputClass: undefined,
  inputUiBaseClass: undefined,
  inputVariant: 'outline',
  overlayGapClass: 'gap-2',
  overlayTextClass: 'text-sm',
  weekStartsOn: 1,
  invalid: false,
  disabled: false,
  ariaLabel: 'Select date'
})

const overlayGapClass = computed(() => props.overlayGapClass)
const overlayTextClass = computed(() => props.overlayTextClass)
const { useMobileShell } = useMobileShellRuntime()
const { content: popoverContent, collisionPadding: floatingCollisionPadding } = useMobileFloatingContent({
  side: 'bottom',
  align: 'start',
  sideOffset: 6,
  mobile: useMobileShell
})

const emit = defineEmits<{
  (e: 'update:modelValue', value: string): void
}>()

const open = ref(false)
const anchorEl = ref<HTMLElement | null>(null)
const inputEl = ref<HTMLInputElement | null>(null)
const isEditing = ref(false)
const draftText = ref('')
const suppressEditOnFocus = ref(false)
const inputModel = computed<string>({
  get: () => (isEditing.value ? draftText.value : ''),
  set: (v) => { draftText.value = v }
})

const parseIsoToCalendarDate = (s: string | null | undefined) => {
  if (!s) return null
  const [yStr = '0', mStr = '0', dStr = '0'] = s.split('-')
  const y = Number.parseInt(yStr, 10)
  const m = Number.parseInt(mStr, 10)
  const d = Number.parseInt(dStr, 10)
  if (!Number.isFinite(y) || !Number.isFinite(m) || !Number.isFinite(d)) return null
  if (y <= 0 || m <= 0 || d <= 0) return null
  return new CalendarDate(y, m, d)
}

const calendarMax = computed<any>(() => parseIsoToCalendarDate(props.max) ?? undefined)
const calendarMin = computed<any>(() => parseIsoToCalendarDate(props.min) ?? undefined)
const nowCalendarDate = computed(() => {
  const d = new Date()
  return new CalendarDate(d.getFullYear(), d.getMonth() + 1, d.getDate())
})

type CalendarDay = { year: number; month: number; day: number }

const calendarValue = computed<any>({
  get: () => parseIsoToCalendarDate(props.modelValue),
  set: (v) => {
    if (!v) {
      emit('update:modelValue', '')
      return
    }
    const y = String(v.year).padStart(4, '0')
    const m = String(v.month).padStart(2, '0')
    const d = String(v.day).padStart(2, '0')
    emit('update:modelValue', `${y}-${m}-${d}`)
    open.value = false
  }
})

const displayLabel = computed(() => {
  const s = props.modelValue
  if (!s) return ''
  const [y, m, d] = s.split('-')
  if (!y || !m || !d) return ''
  return `${d}-${m}-${y}`
})

watch(
  () => props.modelValue,
  () => {
    if (isEditing.value) return
    draftText.value = displayLabel.value
  },
  { immediate: true }
)

const parseUserDateToIso = (raw: string): string | null => {
  const s = raw.trim()
  if (!s) return ''

  // ISO yyyy-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s

  // dd-mm-yyyy (also accept / or . separators)
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (m) {
    const dd = Number.parseInt(m[1] ?? '', 10)
    const mm = Number.parseInt(m[2] ?? '', 10)
    const yyyy = Number.parseInt(m[3] ?? '', 10)
    if (!Number.isFinite(dd) || !Number.isFinite(mm) || !Number.isFinite(yyyy)) return null
    const iso = `${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`
    return iso
  }

  return null
}

const isIsoInRange = (iso: string): boolean => {
  if (!iso) return true
  if (props.min && iso < props.min) return false
  if (props.max && iso > props.max) return false
  return true
}

const draftIsInvalid = computed(() => {
  if (!isEditing.value) return false
  const iso = parseUserDateToIso(draftText.value)
  if (iso == null) return true
  if (!isIsoInRange(iso)) return true
  return false
})

const effectiveInvalid = computed(() => props.invalid || draftIsInvalid.value)

const commitDraft = () => {
  const iso = parseUserDateToIso(draftText.value)
  if (iso == null) return
  if (!isIsoInRange(iso)) return
  emit('update:modelValue', iso)
  draftText.value = displayLabel.value
}

const defaultPlaceholderDate = (): CalendarDate =>
  calendarValue.value
  ?? calendarMax.value
  ?? calendarMin.value
  ?? nowCalendarDate.value

const calendarPlaceholder = ref<any>(defaultPlaceholderDate())

const isCurrentMonthFutureDay = (day: CalendarDay) => {
  const today = nowCalendarDate.value
  return calendarPlaceholder.value?.year === today.year
    && calendarPlaceholder.value?.month === today.month
    && day.year === today.year
    && day.month === today.month
    && day.day > today.day
}

const isSelectedCalendarDay = (day: CalendarDay) => {
  const [year, month, date] = props.modelValue.split('-').map(Number)
  return year === day.year && month === day.month && date === day.day
}

const calendarWeekStartsOn = computed<0 | 1 | 2 | 3 | 4 | 5 | 6>(() => {
  const n = Number(props.weekStartsOn)
  if (!Number.isFinite(n)) return 1
  const clamped = Math.min(6, Math.max(0, Math.trunc(n)))
  return clamped as 0 | 1 | 2 | 3 | 4 | 5 | 6
})

watch(open, (isOpen) => {
  if (!isOpen) return
  // Always open to a valid in-range month/year so the month/year selects
  // never "collapse" due to the placeholder being outside the select items.
  calendarPlaceholder.value = defaultPlaceholderDate()
})

const monthItems = [
  { label: 'January', value: 1 },
  { label: 'February', value: 2 },
  { label: 'March', value: 3 },
  { label: 'April', value: 4 },
  { label: 'May', value: 5 },
  { label: 'June', value: 6 },
  { label: 'July', value: 7 },
  { label: 'August', value: 8 },
  { label: 'September', value: 9 },
  { label: 'October', value: 10 },
  { label: 'November', value: 11 },
  { label: 'December', value: 12 }
]

const compactMonthLabels = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'] as const

const yearItems = computed(() => {
  const maxY = calendarMax.value?.year ?? Math.max(
    new Date().getFullYear(),
    calendarPlaceholder.value?.year ?? 0,
    calendarValue.value?.year ?? 0
  )
  const minY = calendarMin.value?.year ?? 1900
  const out: Array<{ label: string; value: number }> = []
  for (let y = maxY; y >= minY; y--) out.push({ label: String(y), value: y })
  return out
})

const { sizerText: monthSelectSizerText, labelForModelValue: monthLabelForModelValue } = useSelectWidestTrigger(monthItems)
const { sizerText: yearSelectSizerText, labelForModelValue: yearLabelForModelValue } = useSelectWidestTrigger(yearItems)

const monthTriggerLabel = (modelValue: unknown) => {
  const fullLabel = monthLabelForModelValue(modelValue)
  if (!useMobileShell.value) return fullLabel
  const month = Number(modelValue)
  return compactMonthLabels[month - 1] ?? fullLabel
}
const monthTriggerSizerText = computed(() => useMobileShell.value ? 'Sep' : monthSelectSizerText.value)

const selectUi = computed(() => ({
  // Ensure nested dropdowns appear above popovers/modals.
  content: 'z-[140] min-w-fit max-w-[calc(100vw-24px)]',
  value: `${useMobileShell.value ? 'whitespace-nowrap text-xs' : 'truncate'} pointer-events-none text-left`,
  placeholder: `${useMobileShell.value ? 'whitespace-nowrap text-xs' : 'truncate'} text-dimmed text-left`
}))

const selectContent = computed(() => ({
  side: 'bottom' as const,
  sideOffset: 6,
  collisionPadding: floatingCollisionPadding.value
}))

const calendarMonthModel = computed<number>({
  get: () => calendarPlaceholder.value.month,
  set: (m) => {
    if (!Number.isFinite(m) || m < 1 || m > 12) return
    calendarPlaceholder.value = new CalendarDate(calendarPlaceholder.value.year, m, 1)
  }
})

const calendarYearModel = computed<number>({
  get: () => calendarPlaceholder.value.year,
  set: (y) => {
    if (!Number.isFinite(y)) return
    const minY = calendarMin.value?.year ?? 1900
    const maxY = calendarMax.value?.year ?? Math.max(
      new Date().getFullYear(),
      calendarPlaceholder.value?.year ?? 0,
      calendarValue.value?.year ?? 0
    )
    if (y < minY || y > maxY) return
    calendarPlaceholder.value = new CalendarDate(y, calendarPlaceholder.value.month, 1)
  }
})

const stepCalendarMonth = (delta: 1 | -1) => {
  calendarPlaceholder.value = delta === 1
    ? calendarPlaceholder.value.add({ months: 1 })
    : calendarPlaceholder.value.subtract({ months: 1 })
}

const stepCalendarYear = (delta: 1 | -1) => {
  calendarPlaceholder.value = delta === 1
    ? calendarPlaceholder.value.add({ years: 1 })
    : calendarPlaceholder.value.subtract({ years: 1 })
}

const triggerSize = computed(() => props.triggerSize ?? props.size)
const selectSize = computed<'xs' | PickerSize>(() => useMobileShell.value ? 'xs' : props.size)
const calendarSize = computed<'xs' | PickerSize>(() => useMobileShell.value ? 'xs' : props.size)
const calendarButtonSize = computed(() => useMobileShell.value ? 'xs' : (triggerSize.value === 'sm' ? 'xs' : 'sm'))
const widthClass = computed(() => (props.fitContent ? 'w-fit inline-block' : 'w-full'))

const focusInput = async () => {
  await nextTick()
  inputEl.value ??= (anchorEl.value?.querySelector('input') as HTMLInputElement | null) ?? null
  inputEl.value?.focus()
  inputEl.value?.select()
}
</script>

<template>
  <div ref="anchorEl" :class="[widthClass, triggerClass]">
    <div class="relative">
      <UInput
        :id="props.id"
        v-model="inputModel"
        color="neutral"
        :variant="inputVariant"
        :size="triggerSize"
        :placeholder="isEditing ? placeholder : ''"
        :aria-label="ariaLabel"
        :readonly="!isEditing"
        :disabled="props.disabled"
        :class="[props.fitContent ? 'w-fit tabular-nums font-normal' : 'w-full tabular-nums font-normal', props.inputClass]"
        :ui="{
          base: [
            props.inputUiBaseClass,
            effectiveInvalid ? 'ring-2 ring-error' : undefined,
            isEditing
              ? 'text-center placeholder:text-center'
              : '!text-transparent !caret-transparent selection:bg-transparent text-center'
          ].filter(Boolean).join(' ')
        }"
        @focus="
          () => {
            if (suppressEditOnFocus) {
              suppressEditOnFocus = false
              return
            }
            isEditing = true
            open = false
          }
        "
        @blur="
          () => {
            commitDraft()
            isEditing = false
            draftText = displayLabel
          }
        "
        @keydown.enter.prevent="
          () => {
            commitDraft()
            isEditing = false
          }
        "
        @keydown.escape.prevent="
          () => {
            isEditing = false
            draftText = displayLabel
          }
        "
      />

      <!-- Display layer: centered label + icon inside the input group -->
      <div
        v-if="!isEditing"
        :class="['absolute inset-0 flex min-w-0 items-center justify-center px-2.5', overlayGapClass]"
      >
        <button
          type="button"
          :class="[
            useMobileShell ? 'min-w-0 whitespace-nowrap' : 'max-w-[70%] truncate',
            'tabular-nums font-normal text-default',
            overlayTextClass,
            !displayLabel ? 'text-muted' : undefined
          ]"
          :disabled="props.disabled"
          @click="
            () => {
              isEditing = true
              open = false
              void focusInput()
            }
          "
        >
          {{ displayLabel || placeholder }}
        </button>

        <UPopover
          v-model:open="open"
          :reference="anchorEl ?? undefined"
          :content="popoverContent"
          :ui="{
            // Ensure the calendar popover appears above modals (UModal uses z-[80]/z-[90]).
            content: 'z-[120]'
          }"
        >
          <UButton
            icon="i-lucide-calendar"
            color="neutral"
            variant="ghost"
            :disabled="props.disabled"
            :size="calendarButtonSize"
            class="-my-0.5 rounded-full"
            :aria-label="ariaLabel"
            @mousedown="() => { suppressEditOnFocus = true }"
          />

          <template #content>
            <div :class="useMobileShell ? 'w-[min(calc(100vw-24px),18rem)] pb-1' : 'w-fit'">
              <div :class="useMobileShell ? 'flex items-center gap-1.5 px-1.5 pt-1.5' : 'flex items-center gap-2 p-2 pb-0'">
                <div class="flex shrink-0 items-center gap-1">
                  <UButton
                    icon="i-lucide-chevrons-left"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    aria-label="Previous year"
                    @click="stepCalendarYear(-1)"
                  />
                  <UButton
                    icon="i-lucide-chevron-left"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    aria-label="Previous month"
                    @click="stepCalendarMonth(-1)"
                  />
                </div>

                <div class="flex min-w-0 flex-1 items-center justify-center gap-1.5">
                  <USelect
                    v-model="calendarMonthModel"
                    :items="monthItems"
                    :size="selectSize"
                    :content="selectContent"
                    class="w-fit min-w-0 shrink-0 font-medium"
                    :ui="selectUi"
                  >
                    <template #default="{ modelValue: slotModelValue, ui }">
                      <SelectWidestTrigger
                        :model-value="slotModelValue"
                        :ui="ui"
                        placeholder=""
                        :label="monthTriggerLabel(slotModelValue)"
                        :sizer-text="monthTriggerSizerText"
                      />
                    </template>
                  </USelect>

                  <USelect
                    v-model="calendarYearModel"
                    :items="yearItems"
                    :size="selectSize"
                    :content="selectContent"
                    class="w-fit min-w-0 shrink-0 font-medium"
                    :ui="selectUi"
                  >
                    <template #default="{ modelValue: slotModelValue, ui }">
                      <SelectWidestTrigger
                        :model-value="slotModelValue"
                        :ui="ui"
                        placeholder=""
                        :label="yearLabelForModelValue(slotModelValue)"
                        :sizer-text="yearSelectSizerText"
                      />
                    </template>
                  </USelect>
                </div>

                <div class="flex shrink-0 items-center gap-1">
                  <UButton
                    icon="i-lucide-chevron-right"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    aria-label="Next month"
                    @click="stepCalendarMonth(1)"
                  />
                  <UButton
                    icon="i-lucide-chevrons-right"
                    color="neutral"
                    variant="ghost"
                    size="xs"
                    aria-label="Next year"
                    @click="stepCalendarYear(1)"
                  />
                </div>
              </div>

              <UCalendar
                v-model="calendarValue"
                v-model:placeholder="calendarPlaceholder"
                :min-value="calendarMin ?? undefined"
                :max-value="calendarMax ?? undefined"
                :month-controls="false"
                :year-controls="false"
                fixed-weeks
                :size="calendarSize"
                :week-starts-on="calendarWeekStartsOn"
                :ui="{
                  header: 'hidden',
                  cellTrigger: 'data-[outside-view]:opacity-15'
                }"
                :class="useMobileShell ? 'p-1 pt-0.5' : 'p-2 pt-1'"
              >
                <template #day="{ day }">
                  <span
                    class="flex size-full items-center justify-center rounded-full"
                    :class="isCurrentMonthFutureDay(day) && !isSelectedCalendarDay(day)
                      ? 'text-dimmed'
                      : undefined"
                  >
                    {{ day.day }}
                  </span>
                </template>
              </UCalendar>
            </div>
          </template>
        </UPopover>
      </div>
    </div>
  </div>
</template>
