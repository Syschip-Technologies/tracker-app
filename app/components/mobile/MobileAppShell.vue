<script setup lang="ts">
const route = useRoute()

defineProps<{
  settingsActive?: boolean
}>()

const emit = defineEmits<{
  settings: []
}>()

const activeTab = computed(() => {
  if (route.path === '/app') return 'today'
  if (route.path === '/app/mobile-shell-preview') return 'journal'
  if (route.path.startsWith('/app/journal')) return 'journal'
  if (route.path.startsWith('/app/habits')) return 'habits'
  if (route.path.startsWith('/app/story')) return 'story'
  if (route.path.startsWith('/app/settings')) return 'settings'
  return null
})
</script>

<template>
  <div class="mobile-app-frame min-h-dvh bg-default text-default">
    <main class="mobile-app-content">
      <slot />
    </main>
    <MobileBottomTabs
      :active-key="activeTab"
      :settings-active="settingsActive"
      @settings="emit('settings')"
    />
  </div>
</template>
