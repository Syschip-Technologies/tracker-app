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
            <svg viewBox="0 0 32 34" role="presentation" aria-hidden="true">
              <path d="M6 30V15C6 7.8 10.5 3 16 3s10 4.8 10 12v15" />
              <path d="M6 19.5c5.8 0 10.4 3.7 13.5 10.5" />
              <path d="M26 19.5c-4.8 0-8.6 2.3-11.5 6.6" />
              <circle cx="16" cy="11" r="2.7" />
            </svg>
          </span>
          <template v-else>
            <UIcon v-if="tab.icon" :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
          </template>
          <span class="mobile-tab-state-line" aria-hidden="true" />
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
            <svg viewBox="0 0 32 34" role="presentation" aria-hidden="true">
              <path d="M6 30V15C6 7.8 10.5 3 16 3s10 4.8 10 12v15" />
              <path d="M6 19.5c5.8 0 10.4 3.7 13.5 10.5" />
              <path d="M26 19.5c-4.8 0-8.6 2.3-11.5 6.6" />
              <circle cx="16" cy="11" r="2.7" />
            </svg>
          </span>
          <template v-else>
            <UIcon v-if="tab.icon" :name="tab.icon" class="mobile-tab-icon" aria-hidden="true" />
          </template>
          <span class="mobile-tab-state-line" aria-hidden="true" />
          <span class="mobile-tab-label">{{ tab.label }}</span>
        </button>
      </template>
    </div>
  </nav>
</template>
