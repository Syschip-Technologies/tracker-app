<script lang="ts" setup>
const route = useRoute();
const sidebar = useSidebarState();
const pinned = sidebar.pinned;
const setPinned = sidebar.setPinned;
const { theme, setTheme } = useUserPreferences();
const { signOut, signingOut } = useSignOut();
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode();
const menuSigningOut = computed(() => (isDemoMode.value ? exitingDemo.value : signingOut.value));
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
const onWindowFocus = () => { tooltipOpen.value = false; };
const onVisibility = () => { if (document.visibilityState === 'visible') tooltipOpen.value = false; };

onMounted(() => {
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
  habits: 'Habits'
};

const currentView = computed<'home' | 'journal' | 'habits'>(() => {
  const p = route.path || '';
  if (p === '/app' || p === '/app/') return 'home';
  if (p.startsWith('/app/journal')) return 'journal';
  if (p.startsWith('/app/habits'))  return 'habits';
  return 'home';
});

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
const monthItemsForYear = computed(() => {
  const items = monthOptions.slice();
  const now = new Date();
  const currentYear = now.getFullYear();
  const currentMonth = now.getMonth() + 1;
  if (year.value === currentYear) {
    return items.filter((m) => (m.value as number) <= currentMonth);
  }
  return items;
});
const { widestLabel: widestMonthLabel, labelForValue: monthLabelForValue } = useSelectLabelSizing(monthItemsForYear);

const coerceInt = (value: unknown): number | null => {
  if (typeof value === 'number') {
    const n = Number.isFinite(value) ? Math.trunc(value) : NaN;
    return Number.isFinite(n) ? n : null;
  }
  if (typeof value === 'string') {
    const n = Number.parseInt(value, 10);
    return Number.isFinite(n) ? n : null;
  }
  if (value && typeof value === 'object') {
    const v = (value as any).value ?? (value as any).id ?? (value as any).key;
    return coerceInt(v);
  }
  return null;
};

const displayMonthLabel = (modelValue: unknown) => {
  const normalized = coerceInt(modelValue);
  if (normalized == null) return '';
  return monthLabelForValue(normalized);
};

const yearModel = computed({
  get: () => year.value,
  set: (value: number | string) => {
    const numeric = coerceInt(value);
    if (numeric != null) setYear(numeric);
  }
});
const monthModel = computed({
  get: () => month.value,
  set: (value: number | string) => {
    const numeric = coerceInt(value);
    if (numeric != null) setMonth(numeric);
  }
});
const handlePrev = () => {
  if (!showMonths.value) return;
  goPrevMonth();
};
const handleNext = () => {
  if (!showMonths.value) return;
  goNextMonth();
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
</script>

<template>
  <header ref="headerEl" class="sticky top-0 z-50 bg-default ">
    <div class="flex h-14 items-center gap-2 pl-2 pr-3">
      <!-- the removal of the open sidebar tooltip is deliberate, don't reinstate -->
      <UTooltip v-model:open="tooltipOpen" :text="pinned ? 'Unpin sidebar' : 'Pin sidebar'">
        <UButton
          variant="ghost"
          color="neutral"
          :icon="pinned ? 'i-lucide-panel-right-open' : (hoverHamburger ? 'i-ph-push-pin' : 'i-lucide-menu')"
          size="sm"
          class="rounded-full"
          @mouseenter="openSidebarPreview"
          @mouseleave="closeSidebarPreview"
          @focus="tooltipOpen = false"
          @blur="tooltipOpen = false"
          @click="toggleIconClick"
        />
      </UTooltip>

      <Logo class="h-7 w-7" />
      <UBreadcrumb
        :key="route.path"
        :items="breadcrumbItems"
        class="font-display text-base leading-tight flex items-center"
        :ui="{ list: 'flex items-center gap-1.5', link: 'flex items-center gap-1 text-base leading-tight', linkLabel: 'text-base leading-tight' }"
      >
        <template #separator>
          <UIcon name="i-lucide-chevron-right" class="mx-1 h-3.5 w-3.5 text-muted" />
        </template>
      </UBreadcrumb>

      <div v-if="route.path.startsWith('/app/journal')" class="flex flex-1 items-center justify-center">
        <div class="flex items-center gap-2 rounded-full px-2 py-1.5">
          <UButton
            icon="i-lucide-chevron-left"
            variant="ghost"
            color="neutral"
            size="sm"
            :disabled="!showMonths"
            @click="handlePrev"
          />
          <Transition name="fade">
            <USelect
              v-if="showMonths"
              v-model="monthModel"
              :items="monthItemsForYear"
              placeholder="Month"
              size="md"
              class="font-medium"
              :ui="{ content: 'min-w-fit' }"
              :style="{ '--month-select-extra': '0.5rem' }"
            >
              <template #default="{ modelValue, ui }">
                <span class="inline-grid">
                  <span
                    class="col-start-1 row-start-1"
                    :class="modelValue ? ui.value({}) : ui.placeholder({})"
                  >
                    {{ modelValue ? (displayMonthLabel(modelValue) || 'Month') : 'Month' }}
                  </span>
                  <span
                    class="col-start-1 row-start-1 invisible whitespace-nowrap"
                    :style="{ paddingRight: 'var(--month-select-extra)' }"
                    aria-hidden="true"
                  >
                    {{ widestMonthLabel }}
                  </span>
                </span>
              </template>
            </USelect>
          </Transition>
          <USelect
            v-model="yearModel"
            :items="yearItems"
            placeholder="Year"
            size="md"
            class="w-fit min-w-0 font-medium"
          />
          <UButton
            icon="i-lucide-chevron-right"
            variant="ghost"
            color="neutral"
            size="sm"
            :disabled="!showMonths"
            @click="handleNext"
          />
          <UPopover v-model:open="showMonthsPopover" :content="{ side: 'bottom', align: 'center', sideOffset: 4 }">
            <UButton
              icon="i-lucide-chevron-down"
              variant="ghost"
              color="neutral"
              size="sm"
              :aria-expanded="showMonthsPopover"
            />
            <template #content>
              <div class="w-fit space-y-3 p-3 mt-2">
                <div class="flex items-center justify-between gap-3">
                  <span class="text-sm font-medium">Show Entire Year</span>
                  <USwitch :model-value="!showMonths" @update:model-value="(val: boolean) => setShowMonths(!val)" />
                </div>
              </div>
            </template>
          </UPopover>
        </div>
      </div>

      <div class="ml-auto flex items-center gap-2">
        <UButton
          v-if="isDemoMode"
          variant="soft"
          color="primary"
          size="sm"
          icon="i-lucide-flask-conical"
          :loading="exitingDemo"
          @click="handleExitDemoButton"
        >
          Exit Demo
        </UButton>
        <UPopover v-model:open="menuOpen" :content="{ side: 'bottom', align: 'end', sideOffset: 8, class: 'bg-neutral-50 dark:bg-neutral-800' }">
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
