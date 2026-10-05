<script setup lang="ts">
import type { useHabitReminderEditor } from '~/composables/useHabitReminderEditor'

const props = defineProps<{ editor: ReturnType<typeof useHabitReminderEditor>; disabled?: boolean }>()
const { isNative, useMobileShell } = useMobileShellRuntime()
const headingId = useId()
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
  <section :aria-labelledby="headingId" class="min-w-0 space-y-3">
    <div class="flex items-center justify-between gap-3">
      <h3 :id="headingId" class="font-display text-base font-semibold text-highlighted">Reminder</h3>
      <USwitch
        v-model="editor.enabled.value"
        :disabled="disabled || editor.loading.value || !editor.ready.value"
        aria-label="Enable habit reminder"
        class="shrink-0"
      />
    </div>

    <template v-if="editor.loading.value">
      <USkeleton class="h-8 w-full rounded" />
    </template>

    <!-- Load error / not ready -->
    <template v-else-if="!editor.ready.value">
      <p role="alert" class="text-sm text-error">{{ editor.error.value || 'Reminder unavailable.' }}</p>
      <UButton label="Reload" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
    </template>

    <!-- Ready -->
    <template v-else>
      <template v-if="editor.enabled.value">
        <div class="flex min-w-0 flex-wrap items-start gap-x-5 gap-y-3">
          <UFormField label="Time" hint="08:00–21:59" :error="editor.timeError.value || undefined" class="min-w-0 max-w-full">
            <UInput v-model="editor.time.value" type="time" min="08:00" max="21:59" aria-label="Habit reminder time" :disabled="disabled" :ui="{ base: useMobileShell ? 'min-h-11' : undefined }" />
          </UFormField>

          <UFormField label="Time zone" class="min-w-0 max-w-full">
            <UPopover :content="settingsContent">
              <UButton
                :label="editor.timezone.value"
                trailing-icon="i-lucide-chevron-down"
                aria-label="Change account time zone"
                color="neutral" variant="link" size="sm"
                class="max-w-full whitespace-normal px-0"
                :class="useMobileShell ? 'min-h-11' : undefined"
                :ui="{ label: 'min-w-0 text-left [overflow-wrap:anywhere]' }"
                :disabled="disabled || editor.permissionPending.value"
              />
              <template #content>
                <div class="max-w-[calc(100vw-2rem)] space-y-3 p-4">
                  <p class="text-sm text-muted">Applies to all reminders.</p>
                  <ReminderTimeZoneControl @changed="editor.refreshAfterAccountChange()" />
                </div>
              </template>
            </UPopover>
          </UFormField>
        </div>

        <fieldset :disabled="disabled" class="space-y-2">
          <legend class="text-sm font-medium text-highlighted">Days</legend>
          <div class="flex flex-wrap gap-1.5">
            <UButton
              v-for="(day, index) in weekdays"
              :key="day"
              size="sm"
              :label="day.slice(0, 3)"
              :aria-label="day"
              :aria-pressed="editor.daysOfWeek.value.includes(index)"
              color="neutral"
              :class="useMobileShell ? 'min-h-11 min-w-11 justify-center' : undefined"
              :variant="editor.daysOfWeek.value.includes(index) ? 'soft' : 'outline'"
              @click="toggleDay(index)"
            />
          </div>
          <p v-if="editor.daysError.value" role="alert" class="text-sm text-error">{{ editor.daysError.value }}</p>
        </fieldset>

        <p v-if="!isNative" class="text-sm text-muted">Notifications are mobile-only. Install the iOS or Android app to receive them.</p>

        <!-- Notification permission — only shown when delivery is not yet fully enabled -->
        <div v-if="!editor.deliveryOptIn.value || editor.permissionPending.value || editor.permissionMessage.value" class="space-y-2">
          <div class="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
            <UButton label="Allow notifications" size="sm" color="neutral" variant="soft" :class="useMobileShell ? 'min-h-11' : undefined" :loading="editor.permissionPending.value" :disabled="disabled" @click="editor.allowNotifications()" />
            <p v-if="!editor.deliveryOptIn.value" class="text-sm text-muted">Enables delivery for all reminders.</p>
          </div>
          <p v-if="editor.permissionMessage.value" role="status" class="text-xs text-muted">{{ editor.permissionMessage.value }}</p>
        </div>
      </template>

      <!-- Save/conflict errors (post-load, not load errors) -->
      <template v-if="editor.error.value">
        <p role="alert" class="text-sm text-error">{{ editor.error.value }}</p>
        <UButton v-if="editor.conflict.value" label="Reload reminder" color="neutral" variant="soft" :disabled="disabled" @click="editor.reload()" />
      </template>
    </template>
  </section>
</template>
