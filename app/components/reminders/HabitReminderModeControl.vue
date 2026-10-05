<script setup lang="ts">
import type { HabitReminderMode } from '~~/lib/domain/reminders'

const mode = defineModel<HabitReminderMode>({ required: true })
const props = defineProps<{
  disabled?: boolean
  goal?: { trackingMode: string; direction?: string | null; oncePerDay?: boolean; unit?: string; interval?: number }
}>()
const { useMobileShell } = useMobileShellRuntime()
const controlId = useId()
const choices = [
  { label: 'On selected days', value: 'selected_days' },
  { label: 'Only when due', value: 'when_due' }
] satisfies { label: string; value: HabitReminderMode }[]
const hint = computed(() => {
  const goal = props.goal
  if (mode.value === 'when_due') {
    return goal && (goal.unit !== 'day' || (goal.interval ?? 1) > 1)
      && !(goal.trackingMode === 'boolean' && goal.oncePerDay)
      ? 'Follows Today. This goal is usually due near the period’s end.'
      : 'Follows Today’s due status and skips resolved days.'
  }
  if (goal?.direction === 'at-most') return 'Reminds you to log today—not to reach the limit.'
  return goal?.trackingMode === 'boolean' && goal.oncePerDay
    ? 'Skips logged days; stops once the period’s goal is met.'
    : 'Reminds while the period’s goal remains unmet.'
})
</script>

<template>
  <fieldset :disabled="disabled" class="min-w-0 space-y-2">
    <legend class="text-xs font-semibold text-highlighted">Remind me</legend>
    <MobileSegmentedControl v-if="useMobileShell" v-model="mode" :items="choices" block aria-label="Habit reminder mode" />
    <USelect v-else :id="controlId" v-model="mode" :items="choices" :disabled="disabled" aria-label="Habit reminder mode" class="w-full" />
    <p class="text-xs text-muted">{{ hint }}</p>
  </fieldset>
</template>
