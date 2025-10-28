<script setup lang="ts">

const props = withDefaults(defineProps<{ sidebarOpen?: boolean }>(), {
  sidebarOpen: false
});
const emit = defineEmits<{
  (e: 'toggle-drawer'): void
  (e: 'open-settings'): void
}>();

const options = [
  { value: 'diary', label: 'Diary' },
  { value: 'habits', label: 'Habits' },
  { value: 'milestones', label: 'Milestones' }
] as const;

type TabKey = typeof options[number]['value'];

const { tab, setTab } = useViewTab();
const { status } = useSaveStatus();
const { theme, setTheme } = useUserPreferences();
const isPopoverOpen = ref(false);
const { signOut, signingOut } = useSignOut();

const tabModel = computed<TabKey>({
  get: () => tab.value,
  set: (value) => {
    if (tab.value !== value) {
      setTab(value);
    }
  }
});

// UTabs items from header options
const tabItems = computed(() => options.map(o => ({ label: o.label, value: o.value })));

// Equal-width tabs matching the widest label
const tabMinWidth = ref<number>(0);

function computeTabMinWidth() {
  if (!import.meta.client) return;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  // Match UTabs trigger text size and font
  const root = getComputedStyle(document.documentElement);
  const fontFamily = (root.getPropertyValue('--font-sans') || 'Outfit, sans-serif').trim();
  ctx.font = `14px ${fontFamily}`; // text-sm ~= 14px
  let max = 0;
  for (const o of options) {
    const w = Math.ceil(ctx.measureText(o.label).width);
    if (w > max) max = w;
  }
  const horizontalPadding = 24; // px-3 left + px-3 right
  const fudge = 4; // small buffer so text never clips
  tabMinWidth.value = max + horizontalPadding + fudge;
}

onMounted(() => {
  computeTabMinWidth();
});

const openOptions = () => {
  isPopoverOpen.value = false;
  emit('open-settings');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-options-modal'));
  }
};

const handleSignOut = async () => {
  isPopoverOpen.value = false;

  await signOut();
};
</script>

<template>
  <header class="sticky top-0 z-20 border-b border-default/70 bg-default/90 backdrop-blur-xl transition-all duration-300 ease-in-out">
    <div class="grid w-full grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-4 px-4 py-3 sm:px-6">
      <div class="flex items-center gap-3">
        <UButton
          variant="ghost"
          color="neutral"
          class="rounded-full"
          :icon="props.sidebarOpen ? 'i-lucide-panel-left-close' : 'i-lucide-panel-left-open'"
          aria-label="Toggle view options"
          @click="emit('toggle-drawer')"
        />
        <h1 class="font-display text-md font-semibold tracking-tight">Tracker</h1>
      </div>

      <div class="flex justify-center">
        <UTabs
          v-model="tabModel"
          :items="tabItems"
          :content="false"
          color="primary"
          variant="pill"
          size="xs"
          :ui="{
            list: 'eq-tabs rounded-full border border-default/60 bg-muted/70 p-1 shadow-sm backdrop-blur-md gap-1 flex-nowrap',
            // Make text color flip immediately; keep indicator animation slower
            trigger: 'rounded-full px-3 py-1 text-sm font-medium justify-center transition-none data-[state=active]:text-inverted data-[state=inactive]:text-default',
            // rectangular-ish active fill instead of pill by reducing rounding
            indicator: 'rounded-md transition-[translate,width] duration-300'
          }"
          class="flex items-center"
          :style="tabMinWidth ? { '--tab-min-w': tabMinWidth + 'px' } : undefined"
        />
      </div>

      <div class="flex min-w-[180px] items-center justify-end gap-3">
        <SaveIndicator :status="status" />
        <UPopover v-model:open="isPopoverOpen" :content="{ align: 'end', side: 'bottom', sideOffset: 8 }">
          <UButton
            variant="ghost"
            color="neutral"
            class="rounded-full"
            icon="i-lucide-circle-user"
            aria-label="Open profile menu"
          />
          <template #content>
            <div class="w-56 space-y-1 p-2">
              <div class="flex items-center justify-between gap-3 rounded-md px-3 py-2 text-sm transition-colors hover:bg-muted/40">
                <span class="font-medium text-[var(--ui-text)]">Theme</span>
                <UFieldGroup size="xs" class="rounded-full bg-muted/60 p-0.5">
                  <UButton
                    :variant="theme === 'light' ? 'solid' : 'ghost'"
                    color="neutral"
                    icon="i-lucide-sun"
                    :class="[
                      'rounded-l-full rounded-r-none px-2 py-1 hover:bg-transparent',
                      theme === 'light' ? 'bg-default text-black' : 'text-muted'
                    ]"
                    aria-label="Set light theme"
                    @click="setTheme('light')"
                  />
                  <UButton
                    :variant="theme === 'dark' ? 'solid' : 'ghost'"
                    color="neutral"
                    icon="i-lucide-moon-star"
                    :class="[
                      'rounded-r-full rounded-l-none px-2 py-1 hover:bg-transparent',
                      theme === 'dark' ? 'bg-default text-white' : 'text-muted'
                    ]"
                    aria-label="Set dark theme"
                    @click="setTheme('dark')"
                  />
                </UFieldGroup>
              </div>

              <UButton
                variant="ghost"
                color="neutral"
                block
                class="w-full justify-start rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted/40"
                icon="i-lucide-settings-2"
                @click="openOptions"
              >
                Options
              </UButton>

              <UButton
                variant="ghost"
                color="neutral"
                block
                class="w-full justify-start rounded-md px-3 py-2 text-sm font-medium transition-colors hover:bg-muted/40"
                icon="i-lucide-log-out"
                :loading="signingOut"
                :disabled="signingOut"
                @click="handleSignOut"
              >
                Sign Out
              </UButton>
            </div>
          </template>
        </UPopover>
      </div>
    </div>
  </header>
</template>

<style>
/* Equal-width UTabs triggers using the largest label width */
.eq-tabs [role="tab"] {
  width: var(--tab-min-w);
  flex: 0 0 var(--tab-min-w);
  justify-content: center;
}
</style>
