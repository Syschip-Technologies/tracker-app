<script setup lang="ts">
import { buildTimeZoneOptions, detectBrowserTimeZone, isValidTimeZone } from '~/utils/timeZone'

const preferences = useUserPreferences()
const { commit } = useSettingsPersistence()
const { useMobileShell } = useMobileShellRuntime()
const { content: selectContent } = useMobileFloatingContent({
  align: 'start',
  sideOffset: 0,
  mobile: useMobileShell
})

const detectedTimeZone = computed(() => detectBrowserTimeZone())
const selectedTimeZone = computed(() => preferences.storyTimeZone.value ?? detectedTimeZone.value ?? 'UTC')
const timeZoneOptions = computed(() => buildTimeZoneOptions(selectedTimeZone.value, detectedTimeZone.value))

const updateTimeZone = async (value: unknown) => {
  if (!isValidTimeZone(value) || value === preferences.storyTimeZone.value) return
  await commit(() => preferences.setStoryTimeZone(value))
}
</script>

<template>
  <div class="flex max-w-full flex-wrap items-center gap-2" :class="useMobileShell ? 'w-[190px] justify-end' : ''">
    <USelectMenu
      :model-value="selectedTimeZone"
      :items="timeZoneOptions"
      value-key="value"
      label-key="label"
      :search-input="{ placeholder: 'Search time zones' }"
      :content="selectContent"
      :ui="{ content: 'w-(--reka-combobox-trigger-width) min-w-0' }"
      class="max-w-full"
      :class="useMobileShell ? 'w-[190px]' : 'w-72'"
      aria-label="My Story time zone"
      @update:model-value="updateTimeZone"
    />
    <UButton
      v-if="detectedTimeZone && selectedTimeZone !== detectedTimeZone"
      color="neutral"
      :variant="useMobileShell ? 'ghost' : 'outline'"
      size="xs"
      @click="updateTimeZone(detectedTimeZone)"
    >
      Use device
    </UButton>
  </div>
</template>
