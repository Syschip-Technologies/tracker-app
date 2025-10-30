<script lang="ts" setup>
const route = useRoute();
const sidebar = useSidebarState();
const pinned = sidebar.pinned;
const setPinned = sidebar.setPinned;
const { theme, setTheme } = useUserPreferences();
const { signOut, signingOut } = useSignOut();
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
} = useDiaryScope();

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

const currentPath = ref(route.path);

if (import.meta.client) {
  watch(
    () => route.path,
    (path) => { currentPath.value = path; },
    { immediate: true, flush: 'sync' }
  );
}

const formatSegment = (segment: string) => segment
  .split(/[-_]/g)
  .filter(Boolean)
  .map(part => part.slice(0, 1).toUpperCase() + part.slice(1))
  .join(' ');

const breadcrumbItems = computed(() => {
  const rawPath = currentPath.value || '/app';
  const normalized = rawPath.replace(/\/+$/, '') || '/app';

  if (normalized === '/app') {
    return [{ label: 'Tracker', to: '/app' }];
  }

  const knownLabels: Record<string, string> = {
    diary: 'Diary',
    habits: 'Habits',
    milestones: 'Milestones'
  };

  const segments = normalized.replace(/^\/+/, '').split('/');
  const crumbs: Array<{ label: string; to: string }> = [];
  let accumulator = '';

  segments.forEach((segment, index) => {
    accumulator += `/${segment}`;

    if (index === 0) {
      crumbs.push({ label: 'Tracker', to: accumulator });
      return;
    }

    const label = knownLabels[segment] ?? formatSegment(segment);
    crumbs.push({ label, to: accumulator });
  });

  return crumbs;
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
  await signOut();
};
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
        :items="breadcrumbItems"
        class="font-display text-base leading-tight flex items-center"
        :ui="{ list: 'flex items-center gap-1.5', link: 'flex items-center gap-1 text-base leading-tight', linkLabel: 'text-base leading-tight' }"
      >
        <template #separator>
          <UIcon name="i-lucide-chevron-right" class="mx-1 h-3.5 w-3.5 text-muted" />
        </template>
      </UBreadcrumb>

      <div v-if="currentPath.startsWith('/app/diary')" class="flex flex-1 items-center justify-center">
        <div class="flex items-center gap-2 rounded-full bg-muted/10 px-2 py-1.5">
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
              class="w-28 font-medium"
            />
          </Transition>
          <USelect
            v-model="yearModel"
            :items="yearItems"
            placeholder="Year"
            size="md"
            class="w-20 font-medium"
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
                  <span class="text-sm font-medium">Show Month Selector</span>
                  <USwitch :model-value="showMonths" @update:model-value="setShowMonths" />
                </div>
              </div>
            </template>
          </UPopover>
        </div>
      </div>

      <div class="ml-auto">
        <UPopover v-model:open="menuOpen" :content="{ side: 'bottom', align: 'end', sideOffset: 8 }">
          <UButton variant="ghost" color="neutral" icon="i-lucide-more-vertical" size="sm" />
          <template #content>
            <div class="w-45 space-y-2 p-2.5">
              <div class="flex items-center justify-between pl-2.5">
                <span class="text-sm font-medium pt-0.5">Theme</span>
                <UFieldGroup size="xs" class="rounded-full bg-muted/60">
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-sun"
                    size="xs"
                    :class="[
                      'rounded-l-full rounded-r-none px-2 transition-colors',
                      theme === 'light'
                        ? 'bg-neutral-200 text-black hover:!bg-white dark:hover:!bg-white/60'
                        : 'text-muted hover:!bg-neutral-700/30'
                    ]"
                    aria-label="Light theme"
                    @click="setTheme('light')"
                  />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    icon="i-lucide-moon-star"
                    size="xs"
                    :class="[
                      'rounded-r-full rounded-l-none px-2 transition-colors',
                      theme === 'dark'
                        ? 'bg-black text-white hover:!bg-black/60'
                        : 'text-muted hover:!bg-neutral-700/30'
                    ]"
                    aria-label="Dark theme"
                    @click="setTheme('dark')"
                  />
                </UFieldGroup>
              </div>

              <UButton
                label="Settings"
                color="neutral"
                variant="ghost"
                class="w-full justify-start transition-colors hover:bg-neutral-700/30 py-1"
                size="md"
                icon="i-lucide-settings-2"
                @click="openOptionsModal"
              />
              <UButton
                :loading="signingOut"
                label="Sign Out"
                color="error"
                variant="ghost"
                class="w-full py-1 justify-start transition-colors hover:bg-error/10"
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
