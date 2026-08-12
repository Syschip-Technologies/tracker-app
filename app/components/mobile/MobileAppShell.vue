<script setup lang="ts">
const route = useRoute()

const activeTab = computed(() => {
  if (route.path === '/app') return 'today'
  if (route.path === '/app/mobile-shell-preview') return 'journal'
  if (route.path.startsWith('/app/journal')) return 'journal'
  if (route.path.startsWith('/app/habits')) return 'habits'
  if (route.path.startsWith('/app/story')) return 'story'
  if (route.path.startsWith('/app/settings')) return 'settings'
  return null
})

const showBottomTabs = computed(() => route.path === '/app/settings' || !route.path.startsWith('/app/settings/'))
</script>

<template>
  <div class="mobile-app-frame min-h-dvh bg-default text-default" :data-has-bottom-tabs="showBottomTabs">
    <main class="mobile-app-content" :class="{ 'mobile-app-content-without-tabs': !showBottomTabs }">
      <slot />
    </main>
    <MobileBottomTabs
      v-if="showBottomTabs"
      :active-key="activeTab"
    />
  </div>
</template>
