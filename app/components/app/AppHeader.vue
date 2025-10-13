<script setup lang="ts">
import { computed } from 'vue';
import { useColorMode } from '#imports';
import SaveIndicator from '~/components/app/SaveIndicator.vue';
import { useViewTab } from '~/composables/useViewTab';
import { useSaveStatus } from '~/composables/useSaveStatus';

const props = defineProps<{ sidebarOpen?: boolean }>();
const emit = defineEmits<{
  (e: 'toggle-drawer'): void
  (e: 'open-settings'): void
}>();

const options = [
  { value: 'diary', label: 'Diary' },
  { value: 'habits', label: 'Habits' }
] as const;

type TabKey = typeof options[number]['value'];

const { tab, setTab } = useViewTab();
const { status } = useSaveStatus();
const colorMode = useColorMode();
const supabase = useSupabaseClient();
const toast = useToast();

const isPopoverOpen = ref(false);
const signingOut = ref(false);

const tabModel = computed<TabKey>({
  get: () => tab.value,
  set: (value) => {
    if (tab.value !== value) {
      setTab(value);
    }
  }
});

const openOptions = () => {
  isPopoverOpen.value = false;
  emit('open-settings');
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new CustomEvent('open-options-modal'));
  }
};

const handleSignOut = async () => {
  signingOut.value = true;
  isPopoverOpen.value = false;

  try {
    // Sign out from Supabase
    const { error } = await supabase.auth.signOut();

    if (error) throw error;

    // Clear any cached data
    if (import.meta.client) {
      // Clear localStorage items related to auth
      const keysToRemove = Object.keys(localStorage).filter(key =>
        key.includes('supabase') || key.includes('auth')
      );
      keysToRemove.forEach(key => localStorage.removeItem(key));
    }

    // Show success toast
    toast.add({
      title: 'Signed out successfully',
      description: 'You have been signed out of your account',
      color: 'success',
      icon: 'i-lucide-check-circle',
    });

    // Use window.location for hard redirect to ensure clean state
    if (import.meta.client) {
      window.location.href = '/login';
    }

  } catch (error: any) {
    toast.add({
      title: 'Sign out failed',
      description: error.message || 'Failed to sign out. Please try again.',
      color: 'error',
      icon: 'i-lucide-x-circle',
    });
    signingOut.value = false;
  }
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
        <div class="rounded-full border border-default/60 bg-muted/70 p-1 shadow-sm backdrop-blur-md flex gap-1">
          <UButton
            v-for="option in options"
            :key="option.value"
            :variant="tabModel === option.value ? 'solid' : 'ghost'"
            color="primary"
            class="rounded-full px-3 py-1 text-sm font-medium"
            size="xs"
            @click="tabModel = option.value"
          >
            {{ option.label }}
          </UButton>
        </div>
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
            <div class="space-y-1 p-1 w-full">
              <div class="flex items-center justify-between gap-4 px-3 py-2">
                <span class="text-sm font-medium text-[var(--ui-text)]">Theme</span>
                <UFieldGroup size="xs" class="rounded-full bg-muted/60 p-0.5">
                  <UButton
                    :variant="colorMode.preference === 'light' ? 'solid' : 'ghost'"
                    color="neutral"
                    icon="i-lucide-sun"
                    :class="[
                      'rounded-l-full rounded-r-none px-2.5 py-1.5 hover:bg-transparent',
                      colorMode.preference === 'light'
                        ? 'bg-white text-slate-900'
                        : 'text-muted'
                    ]"
                    aria-label="Set light theme"
                    @click="colorMode.preference = 'light'"
                  />
                  <UButton
                    :variant="colorMode.preference === 'dark' ? 'solid' : 'ghost'"
                    color="neutral"
                    icon="i-lucide-moon-star"
                    :class="[
                      'rounded-r-full rounded-l-none px-2.5 py-1.5 hover:bg-transparent',
                      colorMode.preference === 'dark'
                        ? 'bg-slate-900 text-white'
                        : 'text-muted'
                    ]"
                    aria-label="Set dark theme"
                    @click="colorMode.preference = 'dark'"
                  />
                </UFieldGroup>
              </div>
              <div class="border-t border-default/60 my-1" />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    block
                    class="justify-start"
                    icon="i-lucide-settings-2"
                    @click="openOptions"
                  >
                    Options
                  </UButton>
              <div class="border-t border-default/60 my-1" />
                  <UButton
                    variant="ghost"
                    color="neutral"
                    block
                    class="justify-start"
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
