<!--
  Invariants:
  Typed drafts that are invalid (including impossible days such as 31-02) or out of range are rejected and the value kept (commitDraft). A complete valid typed date is emitted while typing, because iOS keeps the input focused when a button is tapped and blur would come too late. Mousedown on the calendar button suppresses text-edit mode. The popover is z-120 so it shows above modals.
  Calendar rendering lives in DateCalendarPanel: current-month future dates stay selectable unless a real max exists and are dimmed (quieter than current, clearer than adjacent-month); full month names in the month grid, abbreviated mobile trigger; fixed weeks and fixed mobile width so the open popover never changes size and flips side.
-->
<script setup lang="ts">
import { isValidStoryDateValue } from '~~/lib/domain/storyDates'

type PickerSize = 'sm' | 'md'
type PickerInputVariant = 'outline' | 'ghost'
type PickerPrecision = 'day' | 'month'

const props = withDefaults(defineProps<{
  modelValue?: string
  id?: string
  min?: string
  max?: string
  placeholder?: string
  precision?: PickerPrecision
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
  calendarInitialDate?: string
  popoverAlign?: 'start' | 'center' | 'end'
  showTodayShortcut?: boolean
  todayDate?: string
}>(), {
  modelValue: '',
  min: undefined,
  max: undefined,
  placeholder: undefined,
  precision: 'day',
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
  ariaLabel: 'Select date',
  calendarInitialDate: '',
  popoverAlign: 'start',
  showTodayShortcut: false,
  todayDate: ''
})

const overlayGapClass = computed(() => props.overlayGapClass)
const overlayTextClass = computed(() => props.overlayTextClass)
const { useMobileShell } = useMobileShellRuntime()
const { content: popoverContent } = useMobileFloatingContent({
  side: 'bottom',
  align: props.popoverAlign,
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
  set: (v) => {
    draftText.value = v
    const iso = parseUserDateToIso(v)
    if (iso && isIsoInRange(iso) && iso !== props.modelValue) emit('update:modelValue', iso)
  }
})
const effectivePlaceholder = computed(() => props.placeholder ?? (props.precision === 'month' ? 'mm-yyyy' : 'dd-mm-yyyy'))

const displayLabel = computed(() => {
  const s = props.modelValue
  if (!s) return ''
  if (props.precision === 'month') {
    const [y, m] = s.split('-')
    if (!y || !m) return ''
    return `${m}-${y}`
  }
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

  const valid = (iso: string) => (isValidStoryDateValue(iso, props.precision) ? iso : null)

  if (props.precision === 'month') {
    if (/^\d{4}-\d{2}$/.test(s)) return valid(s)
    const monthMatch = s.match(/^(\d{1,2})[-/.](\d{4})$/)
    if (!monthMatch) return null
    const month = Number.parseInt(monthMatch[1] ?? '', 10)
    const year = Number.parseInt(monthMatch[2] ?? '', 10)
    if (!Number.isInteger(year) || year < 1 || year > 9999 || month < 1 || month > 12) return null
    return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}`
  }

  // ISO yyyy-mm-dd
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return valid(s)

  // dd-mm-yyyy (also accept / or . separators)
  const m = s.match(/^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})$/)
  if (m) {
    const dd = Number.parseInt(m[1] ?? '', 10)
    const mm = Number.parseInt(m[2] ?? '', 10)
    const yyyy = Number.parseInt(m[3] ?? '', 10)
    if (!Number.isFinite(dd) || !Number.isFinite(mm) || !Number.isFinite(yyyy)) return null
    return valid(`${String(yyyy).padStart(4, '0')}-${String(mm).padStart(2, '0')}-${String(dd).padStart(2, '0')}`)
  }

  return null
}

const isIsoInRange = (iso: string): boolean => {
  if (!iso) return true
  const min = props.precision === 'month' ? props.min?.slice(0, 7) : props.min
  const max = props.precision === 'month' ? props.max?.slice(0, 7) : props.max
  if (min && iso < min) return false
  if (max && iso > max) return false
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
  if (iso !== props.modelValue) emit('update:modelValue', iso)
  draftText.value = displayLabel.value
}

const triggerSize = computed(() => props.triggerSize ?? props.size)
const calendarButtonSize = computed(() => useMobileShell.value ? 'xs' : (triggerSize.value === 'sm' ? 'xs' : 'sm'))
const inputVerticalPaddingClass = computed(() => {
  if (useMobileShell.value) return '!py-2'
  return triggerSize.value === 'sm' ? '!py-1' : '!py-1.5'
})
const widthClass = computed(() => (props.fitContent ? 'inline-block w-fit max-w-full' : 'w-full min-w-0 max-w-full'))

const focusInput = async () => {
  await nextTick()
  inputEl.value ??= (anchorEl.value?.querySelector('input') as HTMLInputElement | null) ?? null
  inputEl.value?.focus()
  inputEl.value?.select()
}
</script>

<template>
  <div ref="anchorEl" :class="[widthClass, triggerClass]">
    <UPopover
      v-if="$slots.trigger"
      v-model:open="open"
      :content="popoverContent"
      :ui="{ content: 'z-[120]' }"
    >
      <slot name="trigger" :open="open" />

      <template #content>
        <DateCalendarPanel
          v-if="open"
          :model-value="props.modelValue"
          :initial-date="props.calendarInitialDate || props.modelValue || props.max || props.min"
          :precision="props.precision"
          :min="props.min"
          :max="props.max"
          :week-starts-on="props.weekStartsOn"
          :size="props.size"
          :show-today-shortcut="props.showTodayShortcut"
          :today="props.todayDate"
          @update:model-value="value => { emit('update:modelValue', value); open = false }"
        />
      </template>
    </UPopover>

    <div v-else class="relative w-full min-w-0 max-w-full">
      <UInput
        :id="props.id"
        v-model="inputModel"
        color="neutral"
        :variant="inputVariant"
        :size="triggerSize"
        :placeholder="isEditing ? effectivePlaceholder : ''"
        :aria-label="ariaLabel"
        :aria-invalid="effectiveInvalid"
        :readonly="!isEditing"
        :disabled="props.disabled"
        :class="[props.fitContent ? 'w-fit tabular-nums font-normal' : 'w-full tabular-nums font-normal', props.inputClass]"
        :ui="{
          base: [
            props.inputUiBaseClass,
            inputVerticalPaddingClass,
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
          {{ displayLabel || effectivePlaceholder }}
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
            <DateCalendarPanel
              v-if="open"
              :model-value="props.modelValue"
              :initial-date="props.calendarInitialDate || props.modelValue || props.max || props.min"
              :precision="props.precision"
              :min="props.min"
              :max="props.max"
              :week-starts-on="props.weekStartsOn"
              :size="props.size"
              :show-today-shortcut="props.showTodayShortcut"
              :today="props.todayDate"
              @update:model-value="value => { emit('update:modelValue', value); open = false }"
            />
          </template>
        </UPopover>
      </div>
    </div>
  </div>
</template>
