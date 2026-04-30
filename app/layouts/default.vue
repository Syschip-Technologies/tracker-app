<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';

const isOptionsModalOpen = ref(false);

// Fallback: listen for global CustomEvent in case the popover blocks emit
if (import.meta.client) {
  window.addEventListener('open-options-modal', () => {
    isOptionsModalOpen.value = true;
  });
}

const { status } = useSaveStatus();
const { pinned, width } = useSidebarState();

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

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('habits:add-habit', onHabitsAddHabit);
});

onBeforeUnmount(() => {
  if (!import.meta.client) return;
  window.removeEventListener('habits:add-habit', onHabitsAddHabit);
});

</script>

<template>
  <div class="min-h-screen bg-default text-default flex flex-col">
    <!-- Thin sticky app header -->
    <AppHeader/>
    <!-- Sidebar shell overlays/pushes content -->
    <SidebarShell />
    <OptionsModal
      v-model:open="isOptionsModalOpen"
    />
    <HabitsManagerModal @add-habit="() => launchAddHabitModal(true)" />
    <!-- Keep AddHabitModal at layout level so it persists when manager closes -->
    <AddHabitModal />
    <main
      :class="'flex-1 pb-6 px-10 transition-[margin-left] duration-300 ease-in-out'"
      :style="Object.assign(pinned ? { marginLeft: width + 'px' } : {})"
    >
      <slot />
    </main>
    <!-- Floating Save Indicator bottom-right -->
    <div class="fixed bottom-4 right-4 z-40">
      <SaveIndicator :status="status" />
    </div>
  </div>
</template>
