<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';

const isOptionsModalOpen = ref(false);

const { pinned, width } = useSidebarState();
const { useMobileShell } = useMobileShellRuntime();

// Habits modals: centralize sequencing
const { isOpen: managerOpen } = useHabitsManager();
const { openCreate: openAddHabit, isOpen: addHabitOpen } = useAddHabit();
// Mount optional flows on first demand, then retain them through leave transitions.
const optionsRequested = ref(false);
const managerRequested = ref(false);
const habitEditorRequested = ref(false);
const optionsMounted = ref(false);
const managerMounted = ref(false);
const habitEditorMounted = ref(false);
const openingOptions = computed(() => isOptionsModalOpen.value && !optionsMounted.value);
const openingOtherFlow = computed(() => (managerOpen.value && !managerMounted.value)
  || (addHabitOpen.value && !habitEditorMounted.value));
watch(isOptionsModalOpen, value => { if (value) optionsRequested.value = true }, { immediate: true });
watch(managerOpen, value => { if (value) managerRequested.value = true }, { immediate: true });
watch(addHabitOpen, value => { if (value) habitEditorRequested.value = true }, { immediate: true });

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
    >
      <slot />
    </MobileAppShell>
    <div v-else class="min-h-screen min-w-0 overflow-x-clip bg-default text-default flex flex-col">
      <!-- Thin sticky app header -->
      <AppHeader/>
      <!-- Sidebar shell overlays/pushes content -->
      <SidebarShell />
      <main
        :class="'min-w-0 flex-1 pb-6 px-10 transition-[margin-left] duration-300 ease-in-out'"
        :style="Object.assign(pinned ? { marginLeft: width + 'px' } : {})"
      >
        <slot />
      </main>
    </div>
    <LazyOptionsModal
      v-if="!useMobileShell && optionsRequested"
      v-model:open="isOptionsModalOpen"
      @vue:mounted="optionsMounted = true"
    />
    <OptionsModalLoading v-if="openingOptions" @dismiss="isOptionsModalOpen = false" />
    <LazyHabitsManagerModal v-if="!useMobileShell && managerRequested" @vue:mounted="managerMounted = true" @add-habit="() => launchAddHabitModal(true)" />
    <LazyMobileHabitsManager v-if="useMobileShell && managerRequested" @vue:mounted="managerMounted = true" @add="() => launchAddHabitModal(true)" />
    <!-- Keep AddHabitModal at layout level so it persists when manager closes -->
    <LazyAddHabitModal v-if="!useMobileShell && habitEditorRequested" @vue:mounted="habitEditorMounted = true" />
    <LazyMobileHabitCreateFlow v-if="useMobileShell && habitEditorRequested" @vue:mounted="habitEditorMounted = true" />
    <div v-if="openingOtherFlow" role="status" class="pointer-events-none fixed inset-x-0 top-1/2 z-[300] flex justify-center">
      <span class="flex items-center gap-2 rounded-full bg-elevated px-4 py-2 text-sm text-default shadow-md">
        <UIcon name="i-lucide-loader-circle" class="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" />
        Opening…
      </span>
    </div>
  </div>
</template>
