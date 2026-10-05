<script setup lang="ts">
import type { HabitReminderMode } from '~~/lib/domain/reminders'

const mode = defineModel<HabitReminderMode>({ required: true })
defineProps<{ disabled?: boolean }>()
const { useMobileShell } = useMobileShellRuntime()
const onlyWhenDue = computed({
  get: () => mode.value === 'when_due',
  set: (checked: boolean) => { mode.value = checked ? 'when_due' : 'selected_days' }
})
</script>

<template>
  <UCheckbox
    v-model="onlyWhenDue"
    :disabled="disabled"
    label="Only remind when due"
    class="min-w-0"
    :ui="{
      root: ['inline-flex flex-row-reverse items-center gap-2.5', useMobileShell ? 'min-h-11' : undefined].filter(Boolean).join(' '),
      wrapper: 'w-auto ms-0',
      label: 'whitespace-nowrap text-sm font-medium text-default'
    }"
  />
</template>
