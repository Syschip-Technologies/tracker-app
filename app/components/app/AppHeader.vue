<script lang="ts" setup>
import { appIcons } from '~/utils/appIcons'
import { useTodayDateParts } from '~/composables/useTodayState';

const route = useRoute();
const routePath = computed(() => route?.path || '/app');
const sidebar = useSidebarState();
const pinned = sidebar.pinned;
const sidebarWidth = sidebar.width;
const setPinned = sidebar.setPinned;
const { theme, setTheme } = useUserPreferences();
const { signOut, signingOut } = useSignOut();
const today = useTodayDateParts();
const {
  year,
  month,
  showMonths,
  monthOptions,
  availableYears,
  contentLoading: journalContentLoading,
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
  const p = routePath.value;
  if (p === '/app' || p === '/app/') return 'home';
  if (p.startsWith('/app/journal')) return 'journal';
  if (p.startsWith('/app/habits'))  return 'habits';
  if (p.startsWith('/app/story')) return 'story';
  return 'home';
});
const showJournalControls = computed(() => currentView.value === 'journal' && journalControlsMounted.value && !journalContentLoading.value);

const storyPanelOpen = useState<boolean>('story.rightPanelOpen', () => true);
const toggleStoryPanel = () => {
  storyPanelOpen.value = !storyPanelOpen.value;
};

const breadcrumbItems = computed(() => {
  const items: Array<{ label: string; to: string }> = [{ label: 'All My Days', to: '/app' }];
  const view = currentView.value;

  if (view === 'home') return items;

  const label = knownViewLabels[view] ?? formatSegment(view);
  items.push({ label, to: routePath.value });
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

const isUsingTextInput = (target: EventTarget | null) => {
  if (!(target instanceof HTMLElement)) return false;
  const tagName = target.tagName;
  return tagName === 'INPUT'
    || tagName === 'TEXTAREA'
    || target.isContentEditable;
};

const onHeaderKeydown = (event: KeyboardEvent) => {
  if (!showJournalControls.value || isUsingTextInput(event.target)) return;
  if (event.key === 'ArrowLeft' && !prevDisabled.value) {
    event.preventDefault();
    handlePrev();
  } else if (event.key === 'ArrowRight' && !nextDisabled.value) {
    event.preventDefault();
    handleNext();
  }
};

onMounted(() => {
  window.addEventListener('keydown', onHeaderKeydown);
});
onBeforeUnmount(() => {
  if (import.meta.client) {
    window.removeEventListener('keydown', onHeaderKeydown);
  }
});

const menuOpen = ref(false);
const { pending: optionsLaunchPending } = useOptionsModalLaunch();
let resolveSettingsMenuExit: (() => void) | null = null;
let handingOffToSettings = false;
const closeMenuForSettings = () => {
  if (!menuOpen.value) return Promise.resolve();
  handingOffToSettings = true;
  return new Promise<void>(resolve => {
    resolveSettingsMenuExit = resolve;
    menuOpen.value = false;
    // The menu's close-autofocus event normally ends the handoff; never let a missed event leave
    // the Settings launch pending (it would ignore every later click until a reload).
    setTimeout(finishSettingsMenuExit, 400);
  });
};
const finishSettingsMenuExit = () => {
  resolveSettingsMenuExit?.();
  resolveSettingsMenuExit = null;
};
const onMenuCloseAutoFocus = (event: Event) => {
  // Settings owns focus after this handoff; do not restore the header trigger.
  if (handingOffToSettings) {
    event.preventDefault();
    finishSettingsMenuExit();
  }
};
watch(menuOpen, open => { if (open) handingOffToSettings = false; });
onBeforeUnmount(finishSettingsMenuExit);
const openOptionsModal = () => {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-options-modal', {
      detail: { beforeOpen: closeMenuForSettings }
    }));
  }
};
const handleSignOut = async () => {
  menuOpen.value = false;
  await signOut();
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

const menuActionRowClass = 'w-full justify-start gap-3 rounded-lg border border-transparent px-3 py-2.5 text-left text-muted transition-colors duration-150 hover:border-transparent hover:bg-[var(--sidebar-view-hover-bg)] hover:text-[var(--sidebar-view-hover-text)]';
const menuStaticRowClass = 'flex w-full items-center justify-between gap-3 rounded-lg px-3 py-2.5 text-left text-muted';
const menuIconClass = 'size-4.5 shrink-0';

const journalControlsStyle = computed(() => ({
  transform: pinned.value ? `translateX(${sidebarWidth.value / 2}px)` : 'translateX(0px)'
}));

const trialAccess = useAccessState();
const trialPaywall = useBillingPaywall();
const trialChipLabel = computed(() => {
  if (trialAccess.archived.value) return 'Free trial ended';
  if (!trialAccess.trialNoticeVisible.value) return null;
  const days = trialAccess.trialDaysLeft.value;
  return days === null ? null : `Free trial · ${days === 1 ? 'last day' : `${days} days left`}`;
});
function openTrialOffer() {
  if (trialAccess.archived.value) trialPaywall.showArchivedOffer();
  else trialPaywall.showPlanDetails();
}
</script>

<template>
  <header
    ref="headerEl"
    class="app-header-shell sticky top-0 z-50"
  >
    <div class="grid h-14 grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 px-2">
      <div class="col-start-1 flex min-w-0 items-center gap-2">
        <!-- the removal of the open sidebar tooltip is deliberate, don't reinstate -->
        <UTooltip v-model:open="tooltipOpen" :text="pinned ? 'Unpin sidebar' : 'Pin sidebar'">
          <UButton
            :aria-label="pinned ? 'Unpin sidebar' : 'Open sidebar'"
            variant="ghost"
            color="neutral"
            :icon="pinned ? 'i-lucide-panel-right-open' : (hoverHamburger ? 'solar:pin-bold' : 'i-lucide-menu')"
            size="sm"
            class="rounded-full"
            @mouseenter="openSidebarPreview"
            @mouseleave="closeSidebarPreview"
            @focus="tooltipOpen = false"
            @blur="tooltipOpen = false"
            @click="toggleIconClick"
          />
        </UTooltip>

        <Logo cut="small" class="mr-1 h-6 flex-none" />
        <UBreadcrumb
          :key="routePath"
          :items="breadcrumbItems"
          class="min-w-0 font-display text-base"
          :ui="{ root: 'min-w-0', list: 'flex min-w-0 items-center gap-1.5', link: 'flex items-center gap-1 text-base leading-tight min-w-0', linkLabel: 'truncate text-base leading-tight' }"
        >
          <template #separator>
            <UIcon name="i-lucide-chevron-right" class="mx-1 size-3.5 text-muted" />
          </template>
        </UBreadcrumb>
      </div>

      <div
        v-if="showJournalControls"
        class="col-start-2 flex items-center justify-self-center transition-transform duration-300 ease-in-out"
        :style="journalControlsStyle"
      >
        <div class="flex items-center gap-2 rounded-full px-2 py-1.5">
          <UButton
            aria-label="Previous"
            icon="i-lucide-chevron-left"
            variant="ghost"
            color="neutral"
            size="sm"
            square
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
            aria-label="Next"
            icon="i-lucide-chevron-right"
            variant="ghost"
            color="neutral"
            size="sm"
            square
            :disabled="nextDisabled"
            @click="handleNext"
          />
          <UPopover v-model:open="showMonthsPopover" :content="{ side: 'bottom', align: 'center', sideOffset: 4 }">
            <UButton
              aria-label="Choose month"
              icon="i-lucide-chevron-down"
              variant="ghost"
              color="neutral"
              size="sm"
              square
              :aria-expanded="showMonthsPopover"
            />
            <template #content>
              <div class="mt-2 w-fit space-y-3 p-3">
                <div class="flex items-center justify-between gap-3">
                  <span class="text-sm font-medium">Show entire year</span>
                  <USwitch v-model="showEntireYearModel" />
                </div>
              </div>
            </template>
          </UPopover>
        </div>
      </div>

      <div class="col-start-3 flex items-center justify-self-end gap-2">
        <!-- T0051: the only web trial reminder (until closed) or trial ended (always); Get Pro opens Pro details. -->
        <div
          v-if="trialChipLabel"
          class="flex items-center gap-1.5 rounded-full bg-muted/60 py-0.5 pl-3 pr-0.5"
          role="status"
          data-testid="trial-chip"
        >
          <UIcon :name="trialAccess.archived.value ? 'i-lucide-archive' : 'i-lucide-hourglass'" class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span class="whitespace-nowrap text-xs font-medium text-muted">{{ trialChipLabel }}</span>
          <UButton size="xs" color="primary" variant="solid" class="rounded-full px-2.5" @click="openTrialOffer">
            Get Pro
          </UButton>
          <UButton
            v-if="!trialAccess.archived.value"
            size="xs"
            color="neutral"
            variant="ghost"
            square
            icon="i-lucide-x"
            class="rounded-full"
            aria-label="Close free trial reminder"
            @click="trialAccess.dismissTrialNotice"
          />
        </div>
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

        <UPopover
          v-model:open="menuOpen"
          :content="{ side: 'bottom', align: 'end', sideOffset: 8, onCloseAutoFocus: onMenuCloseAutoFocus }"
          :ui="{ content: 'w-auto rounded-sm bg-[var(--app-sidebar-bg)] ring ring-default shadow-md' }"
        >
          <UButton aria-label="More options" variant="ghost" color="neutral" :icon="appIcons.more" size="sm" />
          <template #content>
            <div class="inline-grid w-max min-w-0 grid-cols-1 gap-0.5 p-2">
              <div :class="menuStaticRowClass">
                <div class="flex items-center gap-3">
                  <UIcon name="i-lucide-palette" :class="[menuIconClass, 'text-muted']" />
                  <span class="text-sm font-medium leading-none">Theme</span>
                </div>
                <UFieldGroup size="sm" class="flex items-stretch rounded-full bg-muted/60">
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-sun"
                    size="xs"
                    :class="lightThemeButtonClasses"
                    :ui="{ base: 'h-full min-h-0 rounded-none' }"
                    aria-label="Light theme"
                    @click="setTheme('light')"
                  />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-moon-star"
                    size="xs"
                    :class="darkThemeButtonClasses"
                    :ui="{ base: 'h-full min-h-0 rounded-none' }"
                    aria-label="Dark theme"
                    @click="setTheme('dark')"
                  />
                </UFieldGroup>
              </div>

              <UButton
                color="neutral"
                variant="ghost"
                :class="menuActionRowClass"
                size="md"
                @click="openOptionsModal"
              >
                <UIcon :name="optionsLaunchPending ? 'i-lucide-circle-dashed' : appIcons.settings" :class="[menuIconClass, { 'animate-[spin_0.8s_linear_infinite]': optionsLaunchPending }]" />
                <span class="text-sm font-medium">Settings</span>
              </UButton>
              <UButton
                :loading="signingOut"
                color="error"
                variant="ghost"
                class="w-full justify-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-error/10"
                size="md"
                @click="handleSignOut"
              >
                <UIcon name="i-lucide-log-out" :class="menuIconClass" />
                <span class="text-sm font-medium">Sign out</span>
              </UButton>
            </div>
          </template>
        </UPopover>
      </div>
    </div>
  </header>
</template>

<style scoped>
.app-header-shell {
  background: var(--app-header-bg) !important;
  background-image: none !important;
  backdrop-filter: none !important;
  -webkit-backdrop-filter: none !important;
  opacity: 1 !important;
}
</style>
