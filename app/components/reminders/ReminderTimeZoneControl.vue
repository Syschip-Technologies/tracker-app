<!--
  Invariants:
  Account time zone (reminder scheduling) lives in Account/Profile settings; Notifications owns permission and schedules; My Story keeps a separate date-display time zone.
  The first settings fetch sends the device zone so the server can seed the account value (useReminders, api/reminders/settings.get); a "Use device" shortcut appears when they differ.
  Searchable settings selects keep the menu attached to and as wide as the trigger, with search first.
-->
<script setup lang="ts">
import { buildTimeZoneOptions, detectBrowserTimeZone, isValidTimeZone } from '~/utils/timeZone'
const emit = defineEmits<{ changed: [timezone: string] }>()

const reminders = useReminders()
const toast = useToast()
const { useMobileShell } = useMobileShellRuntime()
const { content: selectContent } = useMobileFloatingContent({
  align: 'start',
  sideOffset: 0,
  mobile: useMobileShell
})

const saving = ref(false)
const detectedTimeZone = computed(() => detectBrowserTimeZone())
const selectedTimeZone = computed(() => reminders.settings.value?.timezone ?? detectedTimeZone.value ?? 'UTC')
const timeZoneOptions = computed(() => buildTimeZoneOptions(selectedTimeZone.value, detectedTimeZone.value))

const updateTimeZone = async (value: unknown) => {
  if (!isValidTimeZone(value) || value === reminders.settings.value?.timezone) return
  saving.value = true
  try {
    await reminders.updateSettings({ timezone: value })
    emit('changed', value)
  } catch (error: any) {
    toast.add({
      title: 'Could not change time zone',
      description: error?.data?.statusMessage || error?.data?.message || error?.message,
      color: 'error'
    })
  } finally {
    saving.value = false
  }
}

onMounted(() => {
  if (reminders.settings.value || reminders.isLoading.value) return
  void reminders.fetchSettings().catch(() => {
    toast.add({
      title: 'Could not load time zone',
      description: 'Try opening Account settings again.',
      color: 'error'
    })
  })
})
</script>

<template>
  <div
    class="flex max-w-full flex-wrap items-center gap-2"
    :class="useMobileShell ? 'w-[190px] justify-end' : ''"
  >
    <USelectMenu
      :model-value="selectedTimeZone"
      :items="timeZoneOptions"
      value-key="value"
      label-key="label"
      :search-input="{ placeholder: 'Search time zones' }"
      :content="selectContent"
      :ui="{ content: 'w-(--reka-combobox-trigger-width) min-w-0' }"
      :loading="reminders.isLoading.value || saving"
      :disabled="reminders.isLoading.value || saving"
      class="max-w-full"
      :class="useMobileShell ? 'w-[190px]' : 'w-72'"
      aria-label="Account time zone"
      @update:model-value="updateTimeZone"
    />
    <UButton
      v-if="detectedTimeZone && selectedTimeZone !== detectedTimeZone"
      color="neutral"
      variant="ghost"
      size="xs"
      :disabled="reminders.isLoading.value || saving"
      @click="updateTimeZone(detectedTimeZone)"
    >
      Use device
    </UButton>
  </div>
</template>
