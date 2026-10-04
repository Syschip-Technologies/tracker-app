<script setup lang="ts">
import type { useHabitReminderEditor } from '~/composables/useHabitReminderEditor'

const props = defineProps<{ editor: ReturnType<typeof useHabitReminderEditor>; disabled?: boolean }>()
const { useMobileShell } = useMobileShellRuntime()
const { content: settingsContent } = useMobileFloatingContent({ mobile: useMobileShell, align: 'start', sideOffset: 6 })
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
function toggleDay(day: number) {
  const days = props.editor.daysOfWeek.value
  props.editor.daysOfWeek.value = days.includes(day) ? days.filter(value => value !== day) : [...days, day].sort()
}
</script>

<template>
  <div class="space-y-4 min-w-0">
    <div v-if="editor.loading.value" role="status" class="text-sm text-muted">Loading reminder…</div>
    <template v-else-if="!editor.ready.value">
      <p role="alert" class="text-sm text-error">{{ editor.error.value || 'Reminder unavailable.' }}</p>
      <UButton label="Reload reminder" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
    </template>
    <template v-else>
      <USwitch v-model="editor.enabled.value" label="Remind me" :disabled="disabled" />
      <template v-if="editor.enabled.value">
        <UFormField label="Reminder time" :error="editor.timeError.value || undefined">
          <UInput v-model="editor.time.value" type="time" min="08:00" max="21:59" aria-label="Habit reminder time" :disabled="disabled" />
        </UFormField>
        <fieldset :disabled="disabled" class="space-y-2">
          <legend class="text-sm font-medium text-highlighted">Reminder days</legend>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="(day, index) in weekdays" :key="day"
              :label="day.slice(0, 3)" :aria-label="day" :aria-pressed="editor.daysOfWeek.value.includes(index)"
              color="neutral" :variant="editor.daysOfWeek.value.includes(index) ? 'soft' : 'outline'"
              class="min-h-11 min-w-11 justify-center" @click="toggleDay(index)"
            />
          </div>
          <p v-if="editor.daysError.value" role="alert" class="text-sm text-error">{{ editor.daysError.value }}</p>
        </fieldset>
        <div class="flex min-w-0 flex-wrap items-center gap-2">
          <p class="text-sm text-muted break-words">Time zone: {{ editor.timezone.value }}</p>
          <UPopover :content="settingsContent">
            <UButton label="Account time zone settings" color="neutral" variant="link" class="min-h-11 whitespace-normal text-left" :disabled="disabled || editor.permissionPending.value" />
            <template #content>
              <div class="max-w-[calc(100vw-2rem)] space-y-3 p-4">
                <p class="text-sm text-muted">Changes apply to all reminders on this account.</p>
                <ReminderTimeZoneControl @changed="editor.refreshAfterAccountChange()" />
              </div>
            </template>
          </UPopover>
        </div>
        <p class="text-sm text-muted">Only sent when this habit needs a log, within its schedule. Completed or paused periods stay quiet. Quiet hours: 22:00–08:00.</p>
        <p class="text-sm text-muted">Reminders arrive in the installed Android or iOS app, not the browser. Delivery is best effort.</p>
        <div class="space-y-2">
          <p class="text-sm text-muted">{{ editor.deliveryOptIn.value ? 'Account delivery is on. This device also needs notification permission.' : 'Account delivery is off. Allow notifications to enable delivery for all enabled reminders on this account.' }}</p>
          <UButton label="Allow notifications" color="neutral" variant="soft" :loading="editor.permissionPending.value" :disabled="disabled" @click="editor.allowNotifications()" />
          <p v-if="editor.permissionMessage.value" role="status" class="text-sm text-muted">{{ editor.permissionMessage.value }}</p>
        </div>
      </template>
      <template v-if="editor.error.value">
        <p role="alert" class="text-sm text-error">{{ editor.error.value }}</p>
        <UButton v-if="editor.conflict.value" label="Reload saved reminder (replace draft)" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
      </template>
    </template>
  </div>
</template>
