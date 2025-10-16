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
</script>

<template>
  <div class="min-h-screen bg-default text-default flex flex-col">
    <AppHeader 
      :sidebar-open="isSidebarOpen"
      @toggle-drawer="toggleOptions" 
      @open-settings="openSettingsModal"
    />
    <ViewOptionsSidebar
      v-model:open="isSidebarOpen"
    />
    <OptionsModal
      v-model:open="isOptionsModalOpen"
    />
    <HabitsManagerModal />
    <main
      :class="[
        'flex-1 px-6 py-12 sm:px-10 lg:px-20 transition-all duration-300 ease-in-out',
        isSidebarOpen ? 'ml-48' : 'ml-0'
      ]"
    >
      <slot />
    </main>
  </div>
</template>
