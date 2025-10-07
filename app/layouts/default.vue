<script setup lang="ts">
import { ref } from 'vue';

const isDrawerOpen = ref(false);
const isSidebarOpen = ref(false);
const isOptionsModalOpen = ref(false);

const toggleOptions = () => {
  if (import.meta.client && window.matchMedia('(min-width: 1024px)').matches) {
    isSidebarOpen.value = !isSidebarOpen.value;
  } else {
    isDrawerOpen.value = !isDrawerOpen.value;
  }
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
      @toggle-drawer="toggleOptions" 
      @open-settings="openSettingsModal"
    />
    <AppViewOptionsSidebar
      v-model:open="isSidebarOpen"
      class="hidden lg:block"
    />
    <AppViewOptionsDrawer
      v-model:open="isDrawerOpen"
      class="lg:hidden"
    />
    <AppOptionsModal
      v-model:open="isOptionsModalOpen"
    />
    <main
      :class="[
        'flex-1 px-6 py-12 sm:px-10 lg:px-20 transition-all duration-300 ease-in-out',
        isSidebarOpen ? 'lg:ml-64' : 'lg:ml-0'
      ]"
    >
      <slot />
    </main>
  </div>
</template>
