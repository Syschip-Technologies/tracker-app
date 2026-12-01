<!--
  Invariants: the reminder time control for settings and habit edit; the model is always "HH:mm" (24-hour).
  Hour and minute are a segmented field (typed or arrowed); AM/PM is a separate tap control beside it, on web, iOS and
  Android alike: Reka's day-period segment only changes from key events, which Android keyboards don't send, and the
  device's own time picker looked out of place (owner, 2026-11-27). Attributes (id, aria) go to the field.
-->
<script setup lang="ts">
import { Time } from '@internationalized/date'
import type { TimeValue } from 'reka-ui'

defineOptions({ inheritAttrs: false })
type Period = 'AM' | 'PM'
const time = defineModel<string>({ required: true })
defineProps<{ disabled?: boolean; ariaLabel?: string; invalid?: boolean }>()
const valid = computed(() => /^([01]\d|2[0-3]):([0-5]\d)$/.test(time.value))
const value = computed<TimeValue | undefined>({
  get: () => valid.value ? new Time(Number(time.value.slice(0, 2)), Number(time.value.slice(3, 5))) : undefined,
  set: (value) => {
    time.value = value ? `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}` : ''
  }
})
const periodItems = [{ label: 'AM', value: 'AM' }, { label: 'PM', value: 'PM' }] as const
const period = computed<Period>(() => valid.value && Number(time.value.slice(0, 2)) >= 12 ? 'PM' : 'AM')
function setPeriod(next: Period) {
  if (!valid.value || next === period.value) return
  const hour = Number(time.value.slice(0, 2)) % 12 + (next === 'PM' ? 12 : 0)
  time.value = `${String(hour).padStart(2, '0')}${time.value.slice(2)}`
}
</script>

<template>
  <div class="flex shrink-0 items-center gap-2">
    <UInputTime
      v-bind="$attrs"
      v-model="value"
      :disabled="disabled"
      :aria-label="ariaLabel || 'Reminder time'"
      :aria-invalid="invalid || undefined"
      granularity="minute"
      :hour-cycle="12"
      hide-time-zone
      :color="invalid ? 'error' : 'primary'"
      :highlight="invalid"
      class="shrink-0"
      :ui="{
        base: 'flex-nowrap whitespace-nowrap',
        segment: 'shrink-0 whitespace-nowrap data-[segment=dayPeriod]:hidden'
      }"
    />
    <fieldset :disabled="disabled || !valid" class="contents">
      <MobileSegmentedControl
        :model-value="period"
        :items="periodItems"
        :aria-label="`${ariaLabel || 'Reminder time'}: AM or PM`"
        @update:model-value="setPeriod"
      />
    </fieldset>
  </div>
</template>
