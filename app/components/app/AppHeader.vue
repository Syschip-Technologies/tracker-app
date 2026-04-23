<script lang="ts" setup>
const route = useRoute();
const sidebar = useSidebarState();
const pinned = sidebar.pinned;
const sidebarWidth = sidebar.width;
const setPinned = sidebar.setPinned;
const { theme, setTheme } = useUserPreferences();
const { signOut, signingOut } = useSignOut();
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode();
const menuSigningOut = computed(() => (isDemoMode.value ? exitingDemo.value : signingOut.value));
const today = useTodayDateParts();
const {
  year,
  month,
  showMonths,
  monthOptions,
  availableYears,
  setYear,
  setMonth,
  setShowMonths,
  goPrevMonth,
  goNextMonth
} = useJournalScope();

// Measure header height and expose as CSS var
const headerEl = ref<HTMLElement | null>(null);
const setHeaderVar = () => {
  if (!import.meta.client) return;
  const h = headerEl.value?.offsetHeight || 0;
  if (h > 0) document.documentElement.style.setProperty('--app-header-h', `${h}px`);
};

const hoverHamburger = ref(false);
const tooltipOpen = ref(false);
const journalControlsMounted = ref(false);
const onWindowFocus = () => { tooltipOpen.value = false; };
const onVisibility = () => { if (document.visibilityState === 'visible') tooltipOpen.value = false; };

onMounted(() => {
  journalControlsMounted.value = true;
  setHeaderVar();
  window.addEventListener('resize', setHeaderVar);
  window.addEventListener('focus', onWindowFocus);
  document.addEventListener('visibilitychange', onVisibility);
});
onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('resize', setHeaderVar);
    window.removeEventListener('focus', onWindowFocus);
    document.removeEventListener('visibilitychange', onVisibility);
  }
});

const openSidebarPreview = () => {
  if (pinned.value) return;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sidebar:hover-open'));
  }
  hoverHamburger.value = true;
  tooltipOpen.value = true;
};
const closeSidebarPreview = () => {
  if (pinned.value) return;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sidebar:hover-leave'));
  }
  hoverHamburger.value = false;
  tooltipOpen.value = false;
};
const toggleIconClick = () => {
  if (pinned.value) {
    // Unpin: go to auto-collapse mode
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('sidebar:autocollapse'));
    }
    setPinned(false);
    hoverHamburger.value = false;
    return;
  }
  // Pin
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('sidebar:pin'));
  }
  setPinned(true);
};

const formatSegment = (segment: string) => segment
  .split(/[-_]/g)
  .filter(Boolean)
  .map(part => part.slice(0, 1).toUpperCase() + part.slice(1))
  .join(' ');

const knownViewLabels: Record<string, string> = {
  home: 'Home',
  journal: 'Journal',
  habits: 'Habits',
  story: 'My Story'
};

const currentView = computed<'home' | 'journal' | 'habits' | 'story'>(() => {
  const p = route.path || '';
  if (p === '/app' || p === '/app/') return 'home';
  if (p.startsWith('/app/journal')) return 'journal';
  if (p.startsWith('/app/habits'))  return 'habits';
  if (p.startsWith('/app/story')) return 'story';
  return 'home';
});

const storyPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const toggleStoryPanel = () => {
  storyPanelOpen.value = !storyPanelOpen.value;
};

const breadcrumbItems = computed(() => {
  const items: Array<{ label: string; to: string }> = [{ label: 'Tracker', to: '/app' }];
  const view = currentView.value;

  if (view === 'home') return items;

  const label = knownViewLabels[view] ?? formatSegment(view);
  items.push({ label, to: route.path || '/app' });
  return items;
});


const showMonthsPopover = ref(false);
const yearItems = computed(() => availableYears.value.map((y) => ({ label: String(y), value: y })));
const showEntireYearModel = computed({
  get: () => !showMonths.value,
  set: (val: boolean) => setShowMonths(!val)
});
		const monthItemsForYear = computed(() => {
		  const items = monthOptions.slice();
		  if (year.value === today.value.year) {
		    return items.filter((m) => (m.value as number) <= today.value.month);
		  }
		  return items;
		});
		const { sizerText: monthSelectSizerText, labelForModelValue: monthLabelForModelValue } = useSelectWidestTrigger(monthItemsForYear, { placeholder: 'Month' });
	const yearModel = computed({
	  get: () => year.value,
	  set: (value: number | string) => {
	    const numeric = typeof value === 'string' ? Number.parseInt(value, 10) : value;
	    if (!Number.isNaN(numeric)) {
	      setYear(numeric);
	    }
	  }
	});
const monthModel = computed({
  get: () => month.value,
  set: (value: number | string) => {
    const numeric = typeof value === 'string' ? Number.parseInt(value, 10) : value;
    if (!Number.isNaN(numeric)) {
      setMonth(numeric);
    }
  }
});

const currentYear = computed(() => today.value.year);
const currentMonth = computed(() => today.value.month);
const prevDisabled = computed(() => {
  if (!showMonths.value) {
    return year.value <= 1900;
  }
  return year.value <= 1900 && month.value <= 1;
});
const nextDisabled = computed(() => {
  if (!showMonths.value) {
    return year.value >= currentYear.value;
  }
  // Disable month navigation once we're already at the current month.
  return year.value === currentYear.value && month.value === currentMonth.value;
});

const handlePrev = () => {
  if (showMonths.value) {
    goPrevMonth();
    return;
  }
  if (prevDisabled.value) return;
  setYear(year.value - 1);
};
const handleNext = () => {
  if (showMonths.value) {
    goNextMonth();
    return;
  }
  if (nextDisabled.value) return;
  setYear(year.value + 1);
};

const menuOpen = ref(false);
const openOptionsModal = () => {
  menuOpen.value = false;
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-options-modal'));
  }
};
const handleSignOut = async () => {
  menuOpen.value = false;
  if (isDemoMode.value) {
    await exitDemo();
  } else {
    await signOut();
  }
};

const handleExitDemoButton = async () => {
  if (isDemoMode.value) {
    await exitDemo();
  }
};

const colorMode = import.meta.client ? (useColorMode() as any) : ({ value: 'light' } as any);
const resolvedTheme = computed<'light' | 'dark'>(() => (theme.value === 'system' ? (colorMode.value as 'light' | 'dark') : (theme.value as 'light' | 'dark')));

const lightThemeButtonClasses = computed(() => [
  'rounded-l-full rounded-r-none px-2 transition-colors flex-1 h-full',
  'bg-[var(--ui-color-neutral-50)] text-[var(--ui-color-neutral-800)] hover:bg-[var(--ui-color-neutral-200)]',
  resolvedTheme.value === 'light' ? 'ring-1 ring-[var(--ui-color-neutral-300)] shadow-sm' : ''
]);
const headerDarkBg = computed(() =>
  resolvedTheme.value === 'dark'
    ? 'bg-[var(--ui-color-neutral-900)]'
    : 'bg-[var(--ui-color-neutral-800)]'
);
const darkThemeButtonClasses = computed(() => [
  'rounded-r-full rounded-l-none px-2 transition-colors flex-1 h-full',
  headerDarkBg.value,
  'text-[var(--ui-color-neutral-400)] hover:bg-[var(--ui-color-neutral-700)]',
  resolvedTheme.value === 'dark' ? 'ring-1 ring-[var(--ui-color-neutral-700)] shadow-sm' : ''
]);

const journalControlsStyle = computed(() => ({
  transform: pinned.value ? `translateX(${sidebarWidth.value / 2}px)` : 'translateX(0px)'
}));
</script>

<template>
  <header ref="headerEl" class="sticky top-0 z-50 bg-default">
    <div class="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2">
      <div class="col-start-1 flex min-w-0 items-center gap-2">
        <!-- the removal of the open sidebar tooltip is deliberate, don't reinstate -->
        <UTooltip v-model:open="tooltipOpen" :text="pinned ? 'Unpin sidebar' : 'Pin sidebar'">
          <UButton
            variant="ghost"
            color="neutral"
            :icon="pinned ? 'i-lucide-panel-right-open' : (hoverHamburger ? 'i-lucide-pin' : 'i-lucide-menu')"
            size="sm"
            class="rounded-full"
            @mouseenter="openSidebarPreview"
            @mouseleave="closeSidebarPreview"
            @focus="tooltipOpen = false"
            @blur="tooltipOpen = false"
            @click="toggleIconClick"
          />
        </UTooltip>

        <Logo class="h-7 w-7 flex-none" />
        <UBreadcrumb
          :key="route.path"
          :items="breadcrumbItems"
          class="min-w-0 font-display text-base leading-tight"
          :ui="{ root: 'min-w-0', list: 'flex min-w-0 items-center gap-1.5', link: 'flex items-center gap-1 text-base leading-tight min-w-0', linkLabel: 'truncate text-base leading-tight' }"
        >
          <template #separator>
            <UIcon name="i-lucide-chevron-right" class="mx-1 h-3.5 w-3.5 text-muted" />
          </template>
        </UBreadcrumb>
      </div>

      <div
        v-if="route.path.startsWith('/app/journal')"
        class="col-start-2 flex items-center justify-self-center transition-transform duration-300 ease-in-out"
        :style="journalControlsStyle"
      >
        <template v-if="journalControlsMounted">
          <div class="flex items-center gap-2 rounded-full px-2 py-1.5">
            <UButton
              icon="i-lucide-chevron-left"
              variant="subtle"
              color="neutral"
              size="xs"
              :disabled="prevDisabled"
              @click="handlePrev"
            />
            <USelect
              v-if="showMonths"
              v-model="monthModel"
              :items="monthItemsForYear"
              placeholder="Month"
              size="md"
              class="w-fit min-w-0 font-medium text-left"
              :ui="{ content: 'min-w-fit' }"
              :style="{ '--month-select-extra': '0rem' }"
            >
              <template #default="{ modelValue, ui }">
                <SelectWidestTrigger
                  :model-value="modelValue"
                  :ui="ui"
                  placeholder=""
                  :label="monthLabelForModelValue(modelValue)"
                  :sizer-text="monthSelectSizerText"
                  extra="var(--month-select-extra)"
                />
              </template>
            </USelect>
            <USelect
              v-model="yearModel"
              :items="yearItems"
              placeholder="Year"
              size="md"
              class="w-fit min-w-0 font-medium"
            />
            <UButton
              icon="i-lucide-chevron-right"
              variant="subtle"
              color="neutral"
              size="xs"
              :disabled="nextDisabled"
              @click="handleNext"
            />
            <UPopover v-model:open="showMonthsPopover" :content="{ side: 'bottom', align: 'center', sideOffset: 4 }">
              <UButton
                icon="i-lucide-chevron-down"
                variant="subtle"
                color="neutral"
                size="xs"
                :aria-expanded="showMonthsPopover"
              />
              <template #content>
                <div class="mt-2 w-fit space-y-3 p-3">
                  <div class="flex items-center justify-between gap-3">
                    <span class="text-sm font-medium">Show Entire Year</span>
                    <USwitch v-model="showEntireYearModel" />
                  </div>
                </div>
              </template>
            </UPopover>
          </div>
        </template>
        <div v-else class="flex items-center gap-2 rounded-full px-2 py-1.5">
          <div class="rounded-full bg-elevated px-3 py-1.5 text-sm font-medium text-highlighted">
            {{ showMonths ? (monthOptions[Math.max(month - 1, 0)]?.label ?? 'Month') : 'Year' }}
          </div>
          <div class="rounded-full bg-elevated px-3 py-1.5 text-sm font-medium text-highlighted">
            {{ year }}
          </div>
        </div>
      </div>

      <div class="col-start-3 flex items-center justify-self-end gap-2">
        <UButton
          v-if="isDemoMode"
          variant="outline"
          color="neutral"
          size="sm"
          icon="i-lucide-flask-conical"
          class="app-soft-primary-action"
          :loading="exitingDemo"
          @click="handleExitDemoButton"
        >
          Exit Demo
        </UButton>

        <UButton
          v-if="currentView === 'story'"
          variant="ghost"
          color="neutral"
          :icon="storyPanelOpen ? 'i-lucide-panel-right-close' : 'i-lucide-panel-right-open'"
          size="sm"
          class="rounded-full"
          :aria-label="storyPanelOpen ? 'Close story panel' : 'Open story panel'"
          @click="toggleStoryPanel"
        />

        <UPopover v-model:open="menuOpen" :content="{ side: 'bottom', align: 'end', sideOffset: 8 }">
          <UButton variant="ghost" color="neutral" icon="i-lucide-more-vertical" size="sm" />
          <template #content>
            <div class="grid grid-rows-3 w-48 p-2">
              <div class="flex flex-row w-full items-center px-2.5 gap-2 justify-between transition-colors h-full ">
                <div class="flex items-center gap-2">
                  <UIcon name="i-lucide-palette" class="h-4 w-4 text-muted" />
                  <span class="text-sm font-medium pt-0.5 ml-0.5">Theme</span>
                </div>
                <UFieldGroup size="xs" class="rounded-full h-3/4 bg-muted/60">
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-sun"
                    size="xs"
                    :class="lightThemeButtonClasses"
                    aria-label="Light theme"
                    @click="setTheme('light')"
                  />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-moon-star"
                    size="xs"
                    :class="darkThemeButtonClasses"
                    aria-label="Dark theme"
                    @click="setTheme('dark')"
                  />
                </UFieldGroup>
              </div>

              <UButton
                label="Settings"
                color="neutral"
                variant="ghost"
                class="w-full justify-start transition-colors hover:bg-neutral-700/30 h-full "
                size="md"
                icon="i-lucide-settings-2"
                @click="openOptionsModal"
              />
              <UButton
                v-if="!isDemoMode"
                :loading="menuSigningOut"
                label="Sign Out"
                color="error"
                variant="ghost"
                class="w-full h-full justify-start transition-colors hover:bg-error/10 "
                size="md"
                icon="i-lucide-log-out"
                @click="handleSignOut"
              />
            </div>
          </template>
        </UPopover>
      </div>
    </div>
  </header>
</template>
