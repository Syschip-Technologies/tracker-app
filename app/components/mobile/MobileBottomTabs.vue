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

const tabs: MobileTabItem[] = [
  { key: 'journal', label: 'Journal', icon: 'i-lucide-book-open', to: '/app/journal' },
  { key: 'habits', label: 'Habits', icon: 'i-lucide-list-checks', to: '/app/habits' },
  { key: 'today', label: 'Today', icon: 'i-lucide-circle-dot', to: '/app', primary: true },
  { key: 'story', label: 'Story', icon: 'i-lucide-route', to: '/app/story' },
  { key: 'settings', label: 'Settings', icon: 'i-lucide-settings-2' }
]

const isActive = (tab: MobileTabItem) => {
  if (tab.key === 'settings') return props.settingsActive === true
  return props.activeKey === tab.key
}
</script>

<template>
  <nav
    class="mobile-bottom-tabs fixed inset-x-0 bottom-0 z-40 border-t border-[color:var(--ui-border)] bg-[color:var(--ui-bg)]/95 px-2 pt-1 backdrop-blur"
    aria-label="Primary mobile navigation"
  >
    <div class="mx-auto grid max-w-lg grid-cols-5 items-end gap-1">
      <template v-for="tab in tabs" :key="tab.key">
        <NuxtLink
          v-if="tab.to"
          :to="tab.to"
          class="mobile-tab-button"
          :class="{ 'mobile-tab-button-active': isActive(tab), 'mobile-tab-button-primary': tab.primary }"
          :aria-current="isActive(tab) ? 'page' : undefined"
        >
          <UIcon :name="tab.icon" class="size-5" aria-hidden="true" />
          <span class="text-[11px] leading-none">{{ tab.label }}</span>
        </NuxtLink>
        <button
          v-else
          type="button"
          class="mobile-tab-button"
          :class="{ 'mobile-tab-button-active': isActive(tab), 'mobile-tab-button-primary': tab.primary }"
          :aria-pressed="isActive(tab)"
          @click="emit('settings')"
        >
          <UIcon :name="tab.icon" class="size-5" aria-hidden="true" />
          <span class="text-[11px] leading-none">{{ tab.label }}</span>
        </button>
      </template>
    </div>
  </nav>
</template>
