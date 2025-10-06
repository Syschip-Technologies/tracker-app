<script setup lang="ts">
import { ref } from 'vue';

const isSidebarOpen = ref(false);

const toggleSidebar = () => {
  isSidebarOpen.value = !isSidebarOpen.value;
};

const handleOpenDay = (dateKey: string) => {
  // Emit event to page component to open modal for specific day
  if (import.meta.client) {
    window.dispatchEvent(new CustomEvent('open-day-modal', { detail: { dateKey } }));
  }
  isSidebarOpen.value = false; // Close sidebar when opening modal
};
</script>

<template>
  <div class="min-h-screen bg-default text-default flex flex-col">
    <!-- Header stays full width -->
    <AppHeader @open-drawer="toggleSidebar" />
    
    <!-- Sidebar pushes content -->
    <AppViewOptionsSidebar v-model:open="isSidebarOpen" :on-open-day="handleOpenDay" />
    
    <!-- Main content shifts right when sidebar is open -->
    <main
      :class="[
        'flex-1 px-6 py-12 sm:px-10 lg:px-20 transition-all duration-300 ease-in-out',
        isSidebarOpen ? 'ml-[240px]' : 'ml-0'
      ]"
    >
      <slot />
    </main>
  </div>
</template>
