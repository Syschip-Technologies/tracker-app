<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';
const route = useRoute();
 const isSidebarOpen = ref(false);
 const isOptionsModalOpen = ref(false);

const toggleOptions = () => {
  isSidebarOpen.value = !isSidebarOpen.value;
};

const openSettingsModal = () => {
  isOptionsModalOpen.value = true;
};

// Fallback: listen for global CustomEvent in case the popover blocks emit
if (import.meta.client) {
  window.addEventListener('open-options-modal', () => {
    isOptionsModalOpen.value = true;
  });
}

const { status } = useSaveStatus();
const { pinned, width } = useSidebarState();

const isJournalView = computed(() => {
  const metaView = (route.meta as any)?.appView;
  if (metaView === 'journal') return true;
  const p = String(route.path || '');
  return p.startsWith('/app/journal');
});
const mainPadBottomClass = computed(() => (isJournalView.value ? 'pb-4' : 'pb-10'));

// Habits modals: centralize sequencing
const habitsManager = useHabitsManager();
const { addHabit } = habitsManager;
const { openCreate: openAddHabit } = useAddHabit();


const launchAddHabitModal = async (keepOpen?: boolean | Event) => {
  if (import.meta.client) console.debug('[Habits] Launching AddHabit modal');
  // Preserve Habits Manager open state to allow nested modals
  await nextTick();
  await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  if (import.meta.client) console.debug('[Habits] Opening AddHabit modal');
  openAddHabit();
};

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('habits:add-habit', (e) => launchAddHabitModal(e));
});

onBeforeUnmount(() => {
  if (!import.meta.client) return;
  window.removeEventListener('habits:add-habit', launchAddHabitModal);
});

</script>

<template>
  <div class="min-h-screen bg-default text-default flex flex-col">
    <!-- Thin sticky app header -->
    <AppHeader />
    <!-- Sidebar shell overlays/pushes content -->
    <SidebarShell />
    <OptionsModal
      v-model:open="isOptionsModalOpen"
    />
    <HabitsManagerModal @add-habit="() => launchAddHabitModal(true)" />
    <!-- Keep AddHabitModal at layout level so it persists when manager closes -->
    <AddHabitModal />
    <main
      :class="['flex-1 px-0 pt-0 sm:px-10 lg:px-20 transition-all duration-300 ease-in-out', mainPadBottomClass]"
      :style="Object.assign({ marginTop: 'calc(var(--app-header-h, 48px) - 8px)' }, pinned ? { marginLeft: width + 'px' } : {})"
    >
      <slot />
    </main>
    <!-- Floating Save Indicator bottom-right -->
    <div class="fixed bottom-4 right-4 z-40">
      <SaveIndicator :status="status" />
    </div>
  </div>
</template>
