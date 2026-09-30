<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';
import type { AccountDataView } from '~/composables/useAccountDataModal';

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
const { pending: optionsLaunchPending } = useOptionsModalLaunch();
const accountData = useAccountDataModal();
const accountDataAfterOptions = ref<AccountDataView | null>(null);
watch(managerOpen, value => { if (value) managerRequested.value = true }, { immediate: true });
watch(addHabitOpen, value => { if (value) habitEditorRequested.value = true }, { immediate: true });

const launchAddHabitModal = async (_keepOpen?: boolean | Event, admitted = false) => {
  if (import.meta.client) console.debug('[Habits] Launching AddHabit modal');
  // Preserve Habits Manager open state to allow nested modals
  await nextTick();
  await new Promise((r) => requestAnimationFrame(() => r(undefined)));
  if (import.meta.client) console.debug('[Habits] Opening AddHabit modal');
  await openAddHabit({ admitted });
};

const onHabitsAddHabit = (e: Event) => {
  void launchAddHabitModal(e, Boolean((e as CustomEvent<{ admitted?: boolean }>).detail?.admitted));
};

const onOpenOptionsModal = () => {
  if (optionsLaunchPending.value) return;
  if (optionsMounted.value) {
    isOptionsModalOpen.value = true;
    return;
  }

  optionsLaunchPending.value = true;
  optionsRequested.value = true;
};

const onOptionsMounted = async () => {
  optionsMounted.value = true;
  if (!optionsLaunchPending.value) return;

  // End feedback on the launcher before beginning the modal's single entrance.
  // This also lets a header popover close before the overlay is painted.
  optionsLaunchPending.value = false;
  await nextTick();
  await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
  isOptionsModalOpen.value = true;
};

const openAccountDataFromOptions = (view: AccountDataView) => {
  accountDataAfterOptions.value = view;
  isOptionsModalOpen.value = false;
};

const onOptionsAfterLeave = () => {
  if (!accountDataAfterOptions.value) return;
  accountData.launch('web-settings', accountDataAfterOptions.value);
};

const onAccountDataAfterLeave = () => {
  const returnToOptions = accountData.source.value === 'web-settings';
  accountData.finishLeave();
  accountDataAfterOptions.value = null;
  if (returnToOptions) onOpenOptionsModal();
};

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('open-options-modal', onOpenOptionsModal);
  window.addEventListener('habits:add-habit', onHabitsAddHabit);
});

onBeforeUnmount(() => {
  optionsLaunchPending.value = false;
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
    <div v-else class="min-h-screen min-w-0 bg-default text-default flex flex-col">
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
      @vue:mounted="onOptionsMounted"
      @account-data="openAccountDataFromOptions"
      @after:leave="onOptionsAfterLeave"
    />
    <LazyAccountDataModal
      v-if="accountData.requested.value"
      :open="accountData.open.value"
      :initial-view="accountData.initialView.value"
      @close="accountData.dismiss"
      @after:leave="onAccountDataAfterLeave"
    />
    <LazyHabitsManagerModal v-if="!useMobileShell && managerRequested" @add-habit="() => launchAddHabitModal(true)" />
    <LazyMobileHabitsManager v-if="useMobileShell && managerRequested" @add="() => launchAddHabitModal(true)" />
    <!-- Keep AddHabitModal at layout level so it persists when manager closes -->
    <LazyAddHabitModal v-if="!useMobileShell && habitEditorRequested" />
    <LazyMobileHabitCreateFlow v-if="useMobileShell && habitEditorRequested" />
  </div>
</template>
