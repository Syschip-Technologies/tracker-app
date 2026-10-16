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
</script>

<template>
  <UInputTime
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
      base: useMobileShell
        ? '!px-2.5 !py-1.5 !text-base leading-tight gap-0.5 flex-nowrap whitespace-nowrap'
        : 'flex-nowrap whitespace-nowrap',
      segment: `shrink-0 whitespace-nowrap ${useMobileShell ? 'not-data-[segment=literal]:!w-auto not-data-[segment=literal]:min-w-[2ch] data-[segment=dayPeriod]:min-w-[3ch]' : ''}`
    }"
  />
</template>
