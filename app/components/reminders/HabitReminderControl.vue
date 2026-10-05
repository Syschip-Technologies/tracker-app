<script setup lang="ts">
import type { useHabitReminderEditor } from '~/composables/useHabitReminderEditor'

const props = defineProps<{ editor: ReturnType<typeof useHabitReminderEditor>; disabled?: boolean }>()
const { useMobileShell } = useMobileShellRuntime()
const { content: settingsContent } = useMobileFloatingContent({ mobile: useMobileShell, align: 'start', sideOffset: 6 })
const weekdays = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
// Access the editor's refs directly to avoid false vue/no-mutating-props warnings on ref.value writes.
const editor = computed(() => props.editor)
function toggleDay(day: number) {
  const days = editor.value.daysOfWeek.value
  editor.value.daysOfWeek.value = days.includes(day) ? days.filter(value => value !== day) : [...days, day].sort()
}
</script>

<template>
  <div class="space-y-4 min-w-0">
    <!-- Loading -->
    <template v-if="editor.loading.value">
      <USkeleton class="h-5 w-24 rounded" />
      <USkeleton class="h-8 w-full rounded" />
    </template>

    <!-- Load error / not ready -->
    <template v-else-if="!editor.ready.value">
      <p role="alert" class="text-sm text-error">{{ editor.error.value || 'Reminder unavailable.' }}</p>
      <UButton label="Reload" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
    </template>

    <!-- Ready -->
    <template v-else>
      <div class="flex items-center justify-between gap-3">
        <span class="text-sm font-medium text-highlighted">Reminder</span>
        <USwitch v-model="editor.enabled.value" :disabled="disabled" aria-label="Enable habit reminder" />
      </div>

      <template v-if="editor.enabled.value">
        <UFormField label="Reminder time" :error="editor.timeError.value || undefined">
          <UInput v-model="editor.time.value" type="time" min="08:00" max="21:59" aria-label="Habit reminder time" :disabled="disabled" />
        </UFormField>

        <fieldset :disabled="disabled" class="space-y-2">
          <legend class="text-sm font-medium text-highlighted">Reminder days</legend>
          <div class="flex flex-wrap gap-1.5">
            <UButton
              v-for="(day, index) in weekdays"
              :key="day"
              size="xs"
              :label="day.slice(0, 3)"
              :aria-label="day"
              :aria-pressed="editor.daysOfWeek.value.includes(index)"
              color="neutral"
              :variant="editor.daysOfWeek.value.includes(index) ? 'soft' : 'outline'"
              @click="toggleDay(index)"
            />
          </div>
          <p v-if="editor.daysError.value" role="alert" class="text-sm text-error">{{ editor.daysError.value }}</p>
        </fieldset>

        <!-- Timezone row -->
        <div class="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted">
          <span class="break-all">{{ editor.timezone.value }}</span>
          <UPopover :content="settingsContent">
            <UButton label="Change time zone" color="neutral" variant="link" size="xs" :disabled="disabled || editor.permissionPending.value" />
            <template #content>
              <div class="max-w-[calc(100vw-2rem)] space-y-3 p-4">
                <p class="text-sm text-muted">Changes apply to all reminders on this account.</p>
                <ReminderTimeZoneControl @changed="editor.refreshAfterAccountChange()" />
              </div>
            </template>
          </UPopover>
        </div>

        <p class="text-xs text-muted">Only sent when this habit needs a log within its active schedule. Quiet hours: 22:00–08:00. Delivered via the installed iOS or Android app.</p>

        <!-- Notification permission — only shown when delivery is not yet fully enabled -->
        <div v-if="!editor.deliveryOptIn.value || editor.permissionPending.value || editor.permissionMessage.value" class="space-y-2 rounded-md bg-muted/30 px-3 py-2.5">
          <p class="text-xs text-muted">{{ editor.deliveryOptIn.value ? 'This device still needs notification permission.' : 'Account delivery is off. Allow notifications to enable delivery for all enabled reminders.' }}</p>
          <UButton label="Allow notifications" size="xs" color="neutral" variant="soft" :loading="editor.permissionPending.value" :disabled="disabled" @click="editor.allowNotifications()" />
          <p v-if="editor.permissionMessage.value" role="status" class="text-xs text-muted">{{ editor.permissionMessage.value }}</p>
        </div>
      </template>

      <!-- Save/conflict errors (post-load, not load errors) -->
      <template v-if="editor.error.value">
        <p role="alert" class="text-sm text-error">{{ editor.error.value }}</p>
        <UButton v-if="editor.conflict.value" label="Reload reminder" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
      </template>
    </template>
  </div>
</template>
