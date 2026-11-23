<script setup lang="ts">
import { nextTick, onMounted, onBeforeUnmount } from 'vue';
import type { AccountDataView } from '~/composables/useAccountDataModal';
import { lifeSetupCheckoutReturnPath, peekLifeSetupCheckoutReturn } from '~/utils/lifeSetupCheckoutReturn';
import { LIFE_SETUP_WELCOME_PATH } from '~/utils/firstRunLifeSetup';

const isOptionsModalOpen = ref(false);

const { pinned, width } = useSidebarState();
const { useMobileShell } = useMobileShellRuntime();
useTabDataWarmup();

// Habits modals: centralize sequencing
const { isOpen: managerOpen } = useHabitsManager();
const { openCreate: openAddHabit, isOpen: addHabitOpen } = useAddHabit();
// Mount optional flows on first demand, then retain them through leave transitions.
const optionsRequested = ref(false);
const managerRequested = ref(false);
const habitEditorRequested = ref(false);
const optionsMounted = ref(false);
const { pending: optionsLaunchPending, requested: optionsLaunchRequested } = useOptionsModalLaunch();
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

let prepareOptionsLauncher: (() => Promise<void>) | null = null;
let layoutUnmounted = false;
const finishOptionsLaunch = async () => {
  const prepare = prepareOptionsLauncher;
  prepareOptionsLauncher = null;
  try { await prepare?.(); } catch { /* opening Settings must not depend on the launcher's exit */ }
  if (layoutUnmounted) return;
  optionsLaunchPending.value = false;
  await nextTick();
  if (!layoutUnmounted) isOptionsModalOpen.value = true;
};

const onOpenOptionsModal = (event?: Event) => {
  if (optionsLaunchPending.value || isOptionsModalOpen.value) return;
  prepareOptionsLauncher = (event as CustomEvent<{ beforeOpen?: () => Promise<void> }> | undefined)?.detail?.beforeOpen ?? null;
  optionsLaunchPending.value = true;
  optionsRequested.value = true;
  if (optionsMounted.value) void finishOptionsLaunch();
};

// A section request (e.g. the upgrade link sending a Pro member to Plan) opens Settings; Settings selects it.
watch(optionsLaunchRequested, () => { if (import.meta.client && !useMobileShell.value) onOpenOptionsModal(); });

const onOptionsMounted = () => {
  optionsMounted.value = true;
  if (optionsLaunchPending.value) void finishOptionsLaunch();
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

const route = useRoute();
const router = useRouter();
const billing = useBilling();
// The first run (T0049) is a focused page: no app header or sidebar.
const onboardingRoute = computed(() => route.path === LIFE_SETUP_WELCOME_PATH);
const settingsSectionCookie = useCookie<string>('tracker-settings-last-section', { sameSite: 'lax', maxAge: 60 * 60 * 24 * 365 });

onMounted(() => {
  if (!import.meta.client) return;
  window.addEventListener('open-options-modal', onOpenOptionsModal);
  if (route.query.checkout === 'return' && !useMobileShell.value) {
    // Back from Cashfree's hosted checkout: reopen the Life Setup review that started it, on its page (T0049), or
    // show Settings → Plan, while the server confirms payment.
    const lifeSetupReturn = peekLifeSetupCheckoutReturn();
    const user = useSupabaseUser().value as { id?: string; sub?: string } | null;
    if (lifeSetupReturn && lifeSetupReturn.userId === (user?.id || user?.sub)) {
      void router.replace({ path: lifeSetupCheckoutReturnPath(lifeSetupReturn.surface), query: { setup: 'resume' } });
    } else {
      void router.replace({ query: { ...route.query, checkout: undefined } });
      settingsSectionCookie.value = 'billing';
      onOpenOptionsModal();
    }
    void billing.confirmWebReturn();
  }
  window.addEventListener('habits:add-habit', onHabitsAddHabit);
  // Fetch the Settings chunk once the page is idle, so the first open is not a network round trip.
  if (!useMobileShell.value) {
    const preload = () => { void import('~/components/app/OptionsModal.vue').catch(() => undefined); };
    if ('requestIdleCallback' in window) window.requestIdleCallback(preload, { timeout: 4000 });
    else setTimeout(preload, 2000);
  }
});

onBeforeUnmount(() => {
  layoutUnmounted = true;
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
    <div v-else-if="onboardingRoute" class="min-h-screen min-w-0 bg-default text-default">
      <slot />
    </div>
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
