<script setup lang="ts">
type MobileTabItem = {
  key: 'journal' | 'habits' | 'today' | 'story' | 'settings'
  label: string
  icon: string
  to?: string
  primary?: boolean
}

const props = defineProps<{
  activeKey?: MobileTabItem['key'] | null
  settingsActive?: boolean
}>()

const emit = defineEmits<{
  settings: []
}>()

const haptics = useNativeHaptics()

const tabs: MobileTabItem[] = [
  { key: 'journal', label: 'Journal', icon: 'i-lucide-notebook-pen', to: '/app/journal' },
  { key: 'habits', label: 'Habits', icon: 'i-lucide-check-circle-2', to: '/app/habits' },
  { key: 'today', label: 'Today', icon: 'i-lucide-sun', to: '/app', primary: true },
  { key: 'story', label: 'Story', icon: 'ri:signpost-line', to: '/app/story' },
  { key: 'settings', label: 'Settings', icon: 'i-lucide-settings-2' }
]

const isActive = (tab: MobileTabItem) => {
  if (tab.key === 'settings') return props.settingsActive === true
  return props.activeKey === tab.key
}

const handleTabPress = (tab: MobileTabItem) => {
  if (tab.primary) void haptics.impact('light')
  if (tab.key === 'settings') emit('settings')
}
</script>

<template>
  <nav
    class="mobile-bottom-tabs fixed inset-x-0 bottom-0 z-40 border-t border-[color:var(--ui-border)] bg-[color:var(--ui-bg)]"
    aria-label="Primary mobile navigation"
  >
    <div class="mobile-bottom-tabs-inner">
      <template v-for="tab in tabs" :key="tab.key">
        <NuxtLink
          v-if="tab.to"
          :to="tab.to"
          class="mobile-tab-button"
          :class="{ 'mobile-tab-button-active': isActive(tab), 'mobile-tab-button-primary': tab.primary }"
          :aria-current="isActive(tab) ? 'page' : undefined"
          @click="handleTabPress(tab)"
        >
          <span v-if="tab.primary" class="mobile-tab-primary-icon">
            <UIcon :name="tab.icon" class="size-[19px]" aria-hidden="true" />
          </span>
          <UIcon v-else :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
          <span class="mobile-tab-label">{{ tab.label }}</span>
        </NuxtLink>
        <button
          v-else
          type="button"
          class="mobile-tab-button"
          :class="{ 'mobile-tab-button-active': isActive(tab), 'mobile-tab-button-primary': tab.primary }"
          :aria-pressed="isActive(tab)"
          @click="handleTabPress(tab)"
        >
          <span v-if="tab.primary" class="mobile-tab-primary-icon">
            <UIcon :name="tab.icon" class="size-[19px]" aria-hidden="true" />
          </span>
          <UIcon v-else :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
          <span class="mobile-tab-label">{{ tab.label }}</span>
        </button>
      </template>
    </div>
  </nav>
</template>
