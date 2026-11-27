<!--
  Invariants: the reminder time control for settings and habit edit; the model is always "HH:mm" (24-hour).
  The mobile shell uses the device's own time picker (<input type="time">: Android's clock dialog, iOS's wheel), which
  shows AM/PM per the device setting; Reka's segmented field only changes AM/PM from key events, which Android
  keyboards don't send (owner, 2026-11-27). Desktop keeps the segmented field.
-->
<script setup lang="ts">
import { Time } from '@internationalized/date'
import type { TimeValue } from 'reka-ui'

const time = defineModel<string>({ required: true })
defineProps<{ disabled?: boolean; ariaLabel?: string; invalid?: boolean }>()
const { useMobileShell } = useMobileShellRuntime()
const value = computed<TimeValue | undefined>({
  get: () => /^([01]\d|2[0-3]):([0-5]\d)$/.test(time.value)
    ? new Time(Number(time.value.slice(0, 2)), Number(time.value.slice(3, 5))) : undefined,
  set: (value) => {
    time.value = value ? `${String(value.hour).padStart(2, '0')}:${String(value.minute).padStart(2, '0')}` : ''
  }
})
// The native input reports "HH:mm" (or "HH:mm:ss" if a device adds seconds); keep the model's minute form.
const nativeValue = computed({
  get: () => time.value,
  set: (next: string | number | null | undefined) => {
    const match = /^([01]\d|2[0-3]):([0-5]\d)/.exec(String(next ?? ''))
    time.value = match ? `${match[1]}:${match[2]}` : ''
  }
})
</script>

<template>
  <UInput
    v-if="useMobileShell"
    v-model="nativeValue"
    type="time"
    step="60"
    :disabled="disabled"
    :aria-label="ariaLabel || 'Reminder time'"
    :aria-invalid="invalid || undefined"
    :color="invalid ? 'error' : 'primary'"
    :highlight="invalid"
    class="shrink-0"
    :ui="{ base: '!px-2.5 !py-1.5 leading-tight' }"
  />
  <UInputTime
    v-else
    v-model="value"
    :disabled="disabled"
    :aria-label="ariaLabel || 'Reminder time'"
    :aria-invalid="invalid || undefined"
    granularity="minute"
    hide-time-zone
    :color="invalid ? 'error' : 'primary'"
    :highlight="invalid"
    class="shrink-0"
    :ui="{
      base: 'flex-nowrap whitespace-nowrap',
      segment: 'shrink-0 whitespace-nowrap'
    }"
  />
</template>
