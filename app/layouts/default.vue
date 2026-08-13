<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';

const isOptionsModalOpen = ref(false);
const route = useRoute();

const { pinned, width } = useSidebarState();
const { useMobileShell } = useMobileShellRuntime();
const isMobileSettingsPage = computed(() => useMobileShell.value && route.path === '/app/settings');

watch(isMobileSettingsPage, (isSettingsPage) => {
  if (isSettingsPage) {
    isOptionsModalOpen.value = true;
  } else if (useMobileShell.value) {
    isOptionsModalOpen.value = false;
  }
}, { immediate: true });

// Habits modals: centralize sequencing
useHabitsManager();
const { openCreate: openAddHabit } = useAddHabit();

const launchAddHabitModal = async (_keepOpen?: boolean | Event) => {
  if (import.meta.client) console.debug('[Habits] Launching AddHabit modal');
  // Preserve Habits Manager open state to allow nested modals
  await nextTick();
  await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  if (import.meta.client) console.debug('[Habits] Opening AddHabit modal');
  openAddHabit();
};

const onHabitsAddHabit = (e: Event) => {
  void e;
  void launchAddHabitModal(e);
};

const onOpenOptionsModal = () => {
  isOptionsModalOpen.value = true;
};

const openOptionsModal = () => {
  isOptionsModalOpen.value = true;
};

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('open-options-modal', onOpenOptionsModal);
  window.addEventListener('habits:add-habit', onHabitsAddHabit);
});

onBeforeUnmount(() => {
  if (!import.meta.client) return;
  window.removeEventListener('open-options-modal', onOpenOptionsModal);
  window.removeEventListener('habits:add-habit', onHabitsAddHabit);
});

</script>

<template>
  <div class="contents">
    <MobileAppShell
      v-if="useMobileShell"
      :settings-active="isMobileSettingsPage || isOptionsModalOpen"
      @settings="openOptionsModal"
    >
      <slot />
    </MobileAppShell>
    <div v-else class="min-h-screen bg-default text-default flex flex-col">
      <!-- Thin sticky app header -->
      <AppHeader/>
      <!-- Sidebar shell overlays/pushes content -->
      <SidebarShell />
      <main
        :class="'flex-1 pb-6 px-10 transition-[margin-left] duration-300 ease-in-out'"
        :style="Object.assign(pinned ? { marginLeft: width + 'px' } : {})"
      >
        <slot />
      </main>
    </div>
    <OptionsModal
      v-model:open="isOptionsModalOpen"
      :page-mode="isMobileSettingsPage"
    />
    <HabitsManagerModal @add-habit="() => launchAddHabitModal(true)" />
    <!-- Keep AddHabitModal at layout level so it persists when manager closes -->
    <AddHabitModal />
  </div>
</template>
