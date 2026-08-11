<script setup lang="ts">
type MobileTabItem = {
  key: 'journal' | 'habits' | 'today' | 'story' | 'settings'
  label: string
  icon?: string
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
const route = useRoute()

const tabs: MobileTabItem[] = [
  { key: 'journal', label: 'Journal', icon: 'i-lucide-notebook-pen', to: '/app/journal' },
  { key: 'habits', label: 'Habits', icon: 'i-lucide-check-circle-2', to: '/app/habits' },
  { key: 'today', label: 'Today', to: '/app', primary: true },
  { key: 'story', label: 'Story', icon: 'ri:signpost-line', to: '/app/story' },
  { key: 'settings', label: 'Settings', icon: 'i-lucide-settings-2', to: '/app/settings' }
]

const isActive = (tab: MobileTabItem) => {
  if (tab.key === 'settings') return props.settingsActive === true
  return props.activeKey === tab.key
}

const tabDestination = (tab: MobileTabItem) => {
  if (!tab.to) return undefined
  const isRouteScopedPreview = route.path === '/app/mobile-shell-preview' || route.query.mobileShell === '1'
  return isRouteScopedPreview ? { path: tab.to, query: { mobileShell: '1' } } : tab.to
}

const handleTabPress = (tab: MobileTabItem) => {
  if (tab.primary) void haptics.impact('light')
  if (tab.key === 'settings' && !tab.to) emit('settings')
}
</script>

<template>
  <nav
    class="mobile-bottom-tabs fixed inset-x-0 bottom-0 z-40 bg-[color:var(--mobile-ledger-card)]"
    aria-label="Primary mobile navigation"
  >
    <div class="mobile-bottom-tabs-inner">
      <template v-for="tab in tabs" :key="tab.key">
        <NuxtLink
          v-if="tab.to"
          :to="tabDestination(tab)"
          class="mobile-tab-button"
          :class="{ 'mobile-tab-button-active': isActive(tab), 'mobile-tab-button-primary': tab.primary }"
          :aria-current="isActive(tab) ? 'page' : undefined"
          @click="handleTabPress(tab)"
        >
          <span v-if="tab.primary" class="mobile-tab-primary-icon">
            <svg viewBox="0 0 48 44" role="presentation" aria-hidden="true">
              <path class="mobile-tab-primary-arch" d="M7 42V19C7 9.1 14.6 1 24 1s17 8.1 17 18v23H7Z" />
              <path class="mobile-tab-primary-wave-back" d="M7 26c7.2 0 13.6 3.3 18.8 9.8L30.4 42H7V26Z" />
              <path class="mobile-tab-primary-wave-front" d="M41 26.5c-6.8 0-12.6 3-17.4 9l4.8 6.5H41V26.5Z" />
              <circle class="mobile-tab-primary-orbit" cx="24" cy="13" r="5.25" />
              <circle class="mobile-tab-primary-dot" cx="24" cy="13" r="1.9" />
            </svg>
          </span>
          <template v-else>
            <UIcon v-if="tab.icon" :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
            <span class="mobile-tab-state-dot" aria-hidden="true" />
          </template>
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
            <svg viewBox="0 0 48 44" role="presentation" aria-hidden="true">
              <path class="mobile-tab-primary-arch" d="M7 42V19C7 9.1 14.6 1 24 1s17 8.1 17 18v23H7Z" />
              <path class="mobile-tab-primary-wave-back" d="M7 26c7.2 0 13.6 3.3 18.8 9.8L30.4 42H7V26Z" />
              <path class="mobile-tab-primary-wave-front" d="M41 26.5c-6.8 0-12.6 3-17.4 9l4.8 6.5H41V26.5Z" />
              <circle class="mobile-tab-primary-orbit" cx="24" cy="13" r="5.25" />
              <circle class="mobile-tab-primary-dot" cx="24" cy="13" r="1.9" />
            </svg>
          </span>
          <template v-else>
            <UIcon v-if="tab.icon" :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
            <span class="mobile-tab-state-dot" aria-hidden="true" />
          </template>
          <span class="mobile-tab-label">{{ tab.label }}</span>
        </button>
      </template>
    </div>
  </nav>
</template>
