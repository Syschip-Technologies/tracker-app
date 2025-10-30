<script setup lang="ts">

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
    <HabitsManagerModal />
    <main
      class="flex-1 px-0 pt-0 pb-10 sm:px-10 lg:px-20 transition-all duration-300 ease-in-out"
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
