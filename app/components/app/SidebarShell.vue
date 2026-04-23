<script setup lang="ts">
import { resolveThemeMode } from '~~/lib/utils/themePreferences';

withDefaults(defineProps<{
  // start expanded as per spec
  defaultAutoCollapse?: boolean
}>(), {
  defaultAutoCollapse: false
});

const route = useRoute();
const editDayInput = useState<string>('journal.editDayInput', () => '');
const todayIso = useTodayKeyState().value;

const submitEditDay = () => {
  const target = editDayInput.value.trim();
  if (!target) {
    return;
  }
  window.dispatchEvent(new CustomEvent('journal:go-to-day', { detail: target }));
  editDayInput.value = '';
};

const searchModalOpen = ref(false);
const openSearchModal = () => {
  searchModalOpen.value = true;
};

const handleSearchSelect = (dateKey: string) => {
  if (!dateKey) return;
  window.dispatchEvent(new CustomEvent('journal:go-to-day', { detail: dateKey }));
};

// Sidebar behavior (derive from persisted preference)
const { pinned, setPinned, setWidth } = useSidebarState();
const autoCollapse = computed({
  get: () => !pinned.value,
  set: (v: boolean) => setPinned(!v)
});
const open = ref<boolean>(pinned.value);

// Fixed width to avoid measurement-induced shifts pre-hydration
const DEFAULT_SIDEBAR_WIDTH = 208;
const sidebarWidth = ref<number>(DEFAULT_SIDEBAR_WIDTH);

onMounted(() => {
  if (import.meta.client) {
    const openFromHeader = () => {
      if (!autoCollapse.value) return;
      cancelHeaderCloseTimers();
      headerHoverOpen.value = true;
      if (!open.value) open.value = true;
    };
    const closeFromHeader = () => {
      if (!autoCollapse.value) return;
      scheduleHeaderClose();
    };
    const pinFromHeader = () => {
      cancelHeaderCloseTimers();
      setPinned(true);
      headerHoverOpen.value = false;
      open.value = true;
    };
    const autoFromHeader = () => {
      cancelHeaderCloseTimers();
      setPinned(false);
      headerHoverOpen.value = false;
      open.value = false;
    };
    window.addEventListener('sidebar:hover-open', openFromHeader);
    window.addEventListener('sidebar:hover-leave', closeFromHeader);
    window.addEventListener('sidebar:pin', pinFromHeader);
    window.addEventListener('sidebar:autocollapse', autoFromHeader);
    onBeforeUnmount(() => {
      window.removeEventListener('sidebar:hover-open', openFromHeader);
      window.removeEventListener('sidebar:hover-leave', closeFromHeader);
      window.removeEventListener('sidebar:pin', pinFromHeader);
      window.removeEventListener('sidebar:autocollapse', autoFromHeader);
      cancelHeaderCloseTimers();
    });
  }
});

// Edge trigger hover and sidebar hover state
const edgeHovering = ref(false);
const sidebarHovering = ref(false);
// Track if open was triggered from header hover
const headerHoverOpen = ref(false);
let headerCloseTimer: ReturnType<typeof setTimeout> | null = null;
let headerAfterCloseTimer: ReturnType<typeof setTimeout> | null = null;

const headerAnchored = computed(() => headerHoverOpen.value || headerCloseTimer !== null || headerAfterCloseTimer !== null);

function cancelHeaderCloseTimers() {
  if (headerCloseTimer) {
    clearTimeout(headerCloseTimer);
    headerCloseTimer = null;
  }
  if (headerAfterCloseTimer) {
    clearTimeout(headerAfterCloseTimer);
    headerAfterCloseTimer = null;
  }
}

function scheduleHeaderClose() {
  cancelHeaderCloseTimers();
  headerCloseTimer = setTimeout(() => {
    if (sidebarHovering.value || layoutPopoverOpen.value || otherOptionsPopoverOpen.value) {
      headerCloseTimer = null;
      return;
    }
    edgeHovering.value = false;
    open.value = false;
    headerAfterCloseTimer = setTimeout(() => {
      headerHoverOpen.value = false;
      headerAfterCloseTimer = null;
    }, 380);
    headerCloseTimer = null;
  }, 120);
}
// Keep open state aligned with pinned on changes
watch(pinned, (isPinned) => {
  if (isPinned) {
    open.value = true;
  } else if (!headerAnchored.value && !sidebarHovering.value) {
    open.value = false;
  }
});
// View-specific popovers open state (declare before any watchers/computeds use them)
const layoutPopoverOpen = ref(false);
const otherOptionsPopoverOpen = ref(false);
function onEnterEdge() {
  if (!autoCollapse.value) return;
  // If we opened from header hover, keep anchored under header and ignore edge recenter
  if (headerAnchored.value) return;
  edgeHovering.value = true;
  open.value = true;
}
function onEnterSidebar() {
  sidebarHovering.value = true;
  if (headerCloseTimer) {
    clearTimeout(headerCloseTimer);
    headerCloseTimer = null;
  }
}
function onLeaveSidebar() {
  sidebarHovering.value = false;
  if (!autoCollapse.value) return;
  if (layoutPopoverOpen.value || otherOptionsPopoverOpen.value) return;
  edgeHovering.value = false;
  if (headerHoverOpen.value) {
    scheduleHeaderClose();
    return;
  }
  open.value = false;
}

// When popovers close from outside clicks, collapse the sidebar if auto-collapsed and not hovered
const anyPopoverOpen = computed(() => layoutPopoverOpen.value || otherOptionsPopoverOpen.value);
watch(anyPopoverOpen, (isOpen) => {
  if (!isOpen && autoCollapse.value && !sidebarHovering.value) {
    open.value = false;
  }
});

// View navigation and active state
const current = computed<'home' | 'journal' | 'habits' | 'story'>(() => {
  const p = route.path || '';
  if (p === '/app' || p === '/app/') return 'home';
  if (p.startsWith('/app/journal')) return 'journal';
  if (p.startsWith('/app/habits')) return 'habits';
  if (p.startsWith('/app/story')) return 'story';
  return 'home';
});

// Optimistic highlight on click to avoid perceived lag until route updates
const pendingView = ref<string | null>(null);

watch(current, () => {
  if (pendingView.value !== null) {
    pendingView.value = null;
  }
}, { flush: 'sync' });

// (moved declarations above)

const activeView = computed(() => pendingView.value ?? current.value);
useHead({
  htmlAttrs: {
    'data-app-view': computed(() => activeView.value)
  }
});

const viewButtonClass = 'sidebar-view-card aspect-square w-full flex-col justify-center gap-2 rounded-xl border px-3 py-3 text-center shadow-sm transition-all duration-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary/60';

const sidebarStyle = computed(() => {
  const width = `${sidebarWidth.value}px`;
  const position = 'fixed';
  const radius = 'var(--ui-radius, 0.5rem)';
  const top = autoCollapse.value
    ? (headerAnchored.value ? 'var(--app-header-h, 48px)' : '50%')
    : 'var(--app-header-h, 48px)';
  const transform = autoCollapse.value && !headerAnchored.value ? 'translateY(-50%)' : 'none';
  const bottom = autoCollapse.value ? 'auto' : '0';
  const minHeight = autoCollapse.value ? '66vh' : undefined;
  const backgroundColor = autoCollapse.value
    ? 'var(--app-sidebar-shell-bg)'
    : 'var(--app-sidebar-shell-frost-bg)';

  return {
    width,
    position,
    top,
    transform,
    bottom,
    minHeight,
    backgroundColor,
    border: '1px solid var(--app-sidebar-shell-border)',
    borderTopLeftRadius: '0',
    borderBottomLeftRadius: '0',
    borderTopRightRadius: radius,
    borderBottomRightRadius: radius,
    boxShadow: 'var(--app-sidebar-shell-shadow)',
    backdropFilter: autoCollapse.value ? undefined : 'blur(12px)'
  } as Record<string, string | undefined>;
});

// Theme + settings + view preferences
const {
  journalLayout,
  setJournalLayout,
  showMonthFlowWeekSeparator,
  setMonthFlowWeekSeparator,
  weekStartsOn,
  expandMonthsWithData,
  setExpandMonthsWithData,
  theme,
  setTheme
} = useUserPreferences();
const { showMonths, setShowMonths } = useJournalScope();

const layoutOptions = [
  { label: 'Calendar', value: 'calendar' },
  { label: 'Month Flow', value: 'month-flow' },
  { label: 'Week Flow', value: 'week-flow' }
] as const;

const selectJournalLayout = (value: (typeof layoutOptions)[number]['value']) => {
  setJournalLayout(value as any);
  layoutPopoverOpen.value = false;
};

const showEntireYearModel = computed({
  get: () => !showMonths.value,
  set: (val) => setShowMonths(!val)
});

// Theme selection highlights: resolve system from cookie on SSR
const serverModeCookie = import.meta.server ? useCookie<string | null>('nuxt-color-mode').value : null;
const serverResolvedThemeCookie = import.meta.server ? useCookie<string | null>('tracker-theme-resolved').value : null;
const serverMode = import.meta.server ? resolveThemeMode(serverModeCookie, serverResolvedThemeCookie) : 'light';
const colorMode = import.meta.client ? (useColorMode() as any) : ({ value: serverMode } as any);
const effectiveTheme = computed<'light' | 'dark'>(() => (theme.value === 'system' ? (colorMode.value as 'light' | 'dark') : (theme.value as 'light' | 'dark')));
const sidebarLightThemeButtonClasses = computed(() => [
  'rounded-l-full rounded-r-none px-2 transition-colors flex-1 h-full',
  'bg-[var(--ui-color-neutral-50)] text-[var(--ui-color-neutral-800)] hover:bg-[var(--ui-color-neutral-200)]',
  effectiveTheme.value === 'light' ? 'ring-1 ring-[var(--ui-color-neutral-300)] shadow-sm' : ''
]);
const sidebarDarkBg = computed(() =>
  effectiveTheme.value === 'dark'
    ? 'bg-[var(--ui-color-neutral-900)]'
    : 'bg-[var(--ui-color-neutral-800)]'
);
const sidebarDarkThemeButtonClasses = computed(() => [
  'rounded-r-full rounded-l-none px-2 transition-colors flex-1 h-full',
  sidebarDarkBg.value,
  'text-[var(--ui-color-neutral-400)] hover:bg-[var(--ui-color-neutral-700)]',
  effectiveTheme.value === 'dark' ? 'ring-1 ring-[var(--ui-color-neutral-700)] shadow-sm' : ''
]);

// Habits actions
const { open: openHabitsManager } = useHabitsManager();
const { openCreate: openAddHabit } = useAddHabit();
const openAddHabitFromSidebar = () => {
  // Prefer direct open for reliability; layout also listens for the event.
  openAddHabit();
  if (import.meta.client) window.dispatchEvent(new CustomEvent('habits:add-habit'));
};

// Sign out functionality
const { signOut, signingOut } = useSignOut();
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode();

// Open options modal
const openOptionsModal = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-options-modal'));
  }
};

// Handle sign out
const handleSignOut = async () => {
  if (isDemoMode.value) {
    await exitDemo();
  } else {
    await signOut();
  }
};

// share width with layout so it can push content
watch(sidebarWidth, () => {
  setWidth(sidebarWidth.value);
}, { immediate: true });

// open Options modal via global event
</script>

<template>
  <!-- Edge trigger when autoCollapse is true and sidebar closed -->
  <div v-if="autoCollapse && !open && !headerAnchored" class="fixed left-0 top-0 bottom-0 z-40">
    <!-- subtle visible handle -->
    <div
      class="absolute top-1/2 -translate-y-1/2 h-40 w-3 bg-elevated/80 border border-inverted/30 shadow cursor-pointer rounded-r-sm"
      aria-label="Open sidebar"
      @mouseenter="onEnterEdge"
    />
    <!-- wider invisible hover strip covering ~2/3 viewport height -->
    <div
      class="absolute top-[16.666%] h-[66vh] w-6 bg-transparent cursor-pointer"
      aria-hidden="true"
      @mouseenter="onEnterEdge"
    />
  </div>

  <!-- Sidebar container -->
  <div
    class="fixed left-0 z-40"
    :class="[autoCollapse ? 'pointer-events-auto' : 'top-0 bottom-0']"
    @mouseenter="onEnterSidebar"
    @mouseleave="onLeaveSidebar"
  >
    <Transition name="sidebar-fade" mode="out-in">
    <div
      v-show="open || !autoCollapse"
      :class="[
        'app-sidebar border border-default shadow-sm rounded-tr-sm rounded-br-sm',
        autoCollapse ? '' : 'backdrop-blur-md'
      ]"
      :style="sidebarStyle"
    >
      <div class="p-3 space-y-2">

        <!-- Views -->
        <div class="grid grid-cols-2 gap-2 pt-2">
          <UButton
            variant="ghost"
            color="neutral"
            :class="viewButtonClass"
            size="md"
            to="/app"
            class="rounded-md"
            data-view="home"
            :data-active="activeView === 'home' ? 'true' : 'false'"
            @click="pendingView='home'"
          >
            <span class="flex flex-col items-center justify-center gap-2 text-center">
              <UIcon name="i-lucide-home" class="h-5 w-5 shrink-0" />
              <span class="truncate text-sm font-medium leading-tight">Home</span>
            </span>
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            :class="viewButtonClass"
            size="md"
            to="/app/journal"
            class="rounded-md"
            data-view="journal"
            :data-active="activeView === 'journal' ? 'true' : 'false'"
            @click="pendingView='journal'"
          >
            <span class="flex flex-col items-center justify-center gap-2 text-center">
              <UIcon name="i-lucide-notebook-pen" class="h-5 w-5 shrink-0" />
              <span class="truncate text-sm font-medium leading-tight">Journal</span>
            </span>
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            :class="viewButtonClass"
            size="md"
            to="/app/habits"
            class="rounded-md"
            data-view="habits"
            :data-active="activeView === 'habits' ? 'true' : 'false'"
            @click="pendingView='habits'"
          >
            <span class="flex flex-col items-center justify-center gap-2 text-center">
              <UIcon name="i-lucide-check-square" class="h-5 w-5 shrink-0" />
              <span class="truncate text-sm font-medium leading-tight">Habits</span>
            </span>
          </UButton>
          <UButton
            variant="ghost"
            color="neutral"
            :class="viewButtonClass"
            size="md"
            to="/app/story"
            class="rounded-md"
            data-view="story"
            :data-active="activeView === 'story' ? 'true' : 'false'"
            @click="pendingView='story'"
          >
            <span class="flex flex-col items-center justify-center gap-2 text-center">
              <UIcon name="i-lucide-book-heart" class="h-5 w-5 shrink-0" />
              <span class="truncate text-sm font-medium leading-tight">My Story</span>
            </span>
          </UButton>
        </div>

        <!-- Section: Options (view-specific) -->
        <div v-if="activeView === 'journal' || activeView === 'habits'" class="px-2 py-3">
          <div class="h-px bg-neutral-600/40" />
        </div>

        <!-- Journal options -->
        <template v-if="activeView === 'journal'">
          <div class="flex flex-col gap-1">
            <div class="px-2 py-1">
              <div class="flex items-center gap-2 text-sm font-medium text-default mb-3">
                <span class="inline-flex w-5 justify-center">
                  <UIcon name="i-lucide-calendar-fold" class="h-4 w-4 text-muted" />
                </span>
                <span class="leading-none">Edit Day</span>
              </div>
              <div class="flex justify-center">
                <div class="grid grid-cols-[auto_1.8rem] w-full gap-2 items-stretch">
		                  <DatePopoverPicker
		                    v-model="editDayInput"
		                    :week-starts-on="weekStartsOn"
		                    size="sm"
		                    trigger-size="sm"
		                    trigger-class="w-full justify-center rounded-md"
		                    overlay-gap-class="gap-1"
		                    overlay-text-class="text-xs"
	                    :max="todayIso"
	                    aria-label="Select day to edit"
	                  />
                  <UButton
                    icon="i-lucide-arrow-right"
                    class="app-soft-primary-action w-full justify-center rounded-full border"
                    color="neutral"
                    variant="outline"
                    size="xs"
                    :disabled="!editDayInput"
                    @click="submitEditDay"
                  />
                </div>
              </div>
            </div>

            <UButton
              color="neutral"
              variant="ghost"
              class="justify-start w-full text-left px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
              size="md"
              @click="openSearchModal"
            >
              <span class="inline-flex w-5 justify-center">
                <UIcon name="i-lucide-search" class="h-4 w-4" />
              </span>
              <span class="truncate ml-0.5">Search</span>
            </UButton>

            <UPopover
              v-model:open="layoutPopoverOpen"
              :content="{ side: 'right', align: 'center', sideOffset: 20 }"
              :ui="{ content: 'bg-[var(--app-sidebar-bg)] ring ring-default rounded-sm shadow-md' }"
            >
              <UButton
                color="neutral"
                variant="ghost"
                trailing-icon="i-lucide-chevron-right"
                class="w-full justify-between text-left px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
                size="md"
              >
                <span class="flex items-center gap-2">
                  <span class="inline-flex w-5 justify-center">
                    <UIcon name="i-lucide-layout-panel-top" class="h-4 w-4" />
                  </span>
                  <span class="truncate">Layout</span>
                </span>
              </UButton>
              <template #content>
                <div class="p-3 w-56">
                  <p class="text-sm font-medium mb-2">Layout</p>
                  <div class="space-y-1">
                    <UButton
                      v-for="opt in layoutOptions"
                      :key="opt.value"
                      :color="journalLayout === opt.value ? 'primary' : 'neutral'"
                      :variant="journalLayout === opt.value ? 'solid' : 'ghost'"
                      size="sm"
                      class="w-full justify-start"
                      @click="selectJournalLayout(opt.value)"
                    >
                      <span class="flex items-center justify-between w-full">
                        <span class="text-sm">{{ opt.label }}</span>
                        <UIcon
                          v-if="journalLayout === opt.value"
                          name="i-lucide-check"
                          class="h-4 w-4"
                        />
                      </span>
                    </UButton>
                  </div>
                </div>
              </template>
            </UPopover>

            <UPopover
              v-model:open="otherOptionsPopoverOpen"
              :content="{ side: 'right', align: 'center', sideOffset: 20 }"
              :ui="{ content: 'bg-[var(--app-sidebar-bg)] ring ring-default rounded-sm shadow-md' }"
            >
              <UButton
                color="neutral"
                variant="ghost"
                trailing-icon="i-lucide-chevron-right"
                class="w-full justify-between text-left px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
                size="md"
              >
                <span class="flex items-center gap-2">
                  <span class="inline-flex w-5 justify-center">
                    <UIcon name="i-lucide-sliders-horizontal" class="h-4 w-4" />
                  </span>
                  <span class="truncate">Other Options</span>
                </span>
              </UButton>
              <template #content>
                <div class="p-3 w-64 space-y-3">
                  <div class="flex items-center justify-between gap-2">
                    <span class="text-sm">Show Entire Year</span>
                    <USwitch
                      v-model="showEntireYearModel"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                    />
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5">
                      <span class="text-sm">Month Flow Dividers</span>
                      <UTooltip text="Show a divider between weeks in Month Flow layout" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <USwitch
                      :model-value="showMonthFlowWeekSeparator"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                      @update:model-value="setMonthFlowWeekSeparator"
                    />
                  </div>
                  <div class="flex items-center justify-between gap-2">
                    <div class="flex items-center gap-1.5">
                      <span class="text-sm">Expand Months with Data</span>
                      <UTooltip text="Automatically expand months with entries in entire year view" :content="{ side: 'top' }">
                        <UIcon name="i-lucide-info" class="size-4 text-muted hover:text-default" />
                      </UTooltip>
                    </div>
                    <USwitch
                      :model-value="expandMonthsWithData"
                      :ui="{ base: 'data-[state=unchecked]:bg-[var(--app-sidebar-toggle-bg)] data-[state=checked]:bg-[var(--app-toggle-active-bg)]' }"
                      @update:model-value="setExpandMonthsWithData"
                    />
                  </div>
                </div>
              </template>
            </UPopover>
          </div>
        </template>

        <!-- Habits options -->
        <template v-else-if="activeView === 'habits'">
          <div class="flex flex-col gap-1">
            <UButton
              color="neutral"
              variant="ghost"
              class="justify-start px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
              size="md"
              @click="openHabitsManager()"
            >
              <span class="inline-flex w-5 justify-center">
                <UIcon name="i-lucide-pencil-line" class="h-4 w-4" />
              </span>
              <span class="truncate ml-0.5">Edit Habits</span>
            </UButton>
            <UButton
              color="neutral"
              variant="ghost"
              class="justify-start px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
              size="md"
              @click="openAddHabitFromSidebar"
            >
              <span class="inline-flex w-5 justify-center">
                <UIcon name="i-lucide-plus-circle" class="h-4 w-4" />
              </span>
              <span class="truncate ml-0.5">Add Habit</span>
            </UButton>
          </div>
        </template>

        <!-- Section: App -->
        <div class="px-2 py-3">
          <div class="h-px bg-neutral-600/40" />
        </div>

        <!-- App options -->
        <div class="flex flex-col gap-1">
          <div class="flex items-center justify-between w-full h-9 px-2">
            <div class="flex items-center gap-2">
              <span class="inline-flex w-5 justify-center">
                <UIcon name="i-lucide-palette" class="h-4 w-4 text-muted" />
              </span>
              <span class="text-sm font-medium text-default leading-none">Theme</span>
            </div>
              <ClientOnly>
                <UFieldGroup size="sm" class="rounded-full bg-muted/60 flex items-stretch">
                  <UButton
                    variant="ghost"
                    color="neutral"
                    size="xs"
                    icon="i-lucide-sun"
                    :class="sidebarLightThemeButtonClasses"
                    :ui="{ base: 'h-full min-h-0 rounded-none' }"
                    aria-label="Light theme"
                    @click="setTheme('light')"
                  />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    size="xs"
                    icon="i-lucide-moon-star"
                    :class="sidebarDarkThemeButtonClasses"
                    :ui="{ base: 'h-full min-h-0 rounded-none' }"
                    aria-label="Dark theme"
                    @click="setTheme('dark')"
                  />
                </UFieldGroup>
                <template #fallback>
                  <div class="h-6 w-14 rounded-full bg-muted/60" aria-hidden="true" />
                </template>
              </ClientOnly>
          </div>

          <UButton
            color="neutral"
            variant="ghost"
            class="w-full justify-start px-2 transition-colors hover:bg-neutral-200/80 dark:hover:bg-neutral-700/40"
            size="md"
            @click="openOptionsModal"
          >
            <span class="inline-flex w-5 justify-center">
              <UIcon name="i-lucide-settings-2" class="h-4 w-4" />
            </span>
            <span class="truncate ml-0.5">Settings</span>
          </UButton>
          <UButton
            :loading="isDemoMode ? exitingDemo : signingOut"
            :color="isDemoMode ? 'primary' : 'error'"
            :variant="isDemoMode ? 'solid' : 'ghost'"
            class="w-full justify-start px-2 transition-colors"
            size="md"
            @click="handleSignOut"
          >
            <span class="inline-flex w-5 justify-center">
              <UIcon name="i-lucide-log-out" class="h-4 w-4" />
            </span>
            <span class="truncate ml-0.5">{{ isDemoMode ? 'Exit Demo' : 'Sign Out' }}</span>
          </UButton>
        </div>

        <!-- Expand if autoCollapse true and user wants to pin -->
        <!-- Removed bottom pin row in auto-collapse; pin is now in header row -->
      </div>
    </div>
    </Transition>
  </div>

  <JournalSearchModal v-model:open="searchModalOpen" @select="handleSearchSelect" />
</template>
