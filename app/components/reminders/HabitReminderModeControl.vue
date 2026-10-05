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
    :description="onlyWhenDue ? 'Uses Today’s due rules on your selected days.' : undefined"
    class="min-w-0"
    :ui="{ root: useMobileShell ? 'min-h-11 items-center' : undefined, label: 'whitespace-normal', description: 'whitespace-normal' }"
  />
</template>
