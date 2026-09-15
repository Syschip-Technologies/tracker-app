<script setup lang="ts">
import { OPTIONS_MODAL_SIZE_CLASS, OPTIONS_NAV_GROUPS, normalizeOptionsSectionId } from '~/utils/optionsModal';

const emit = defineEmits<{
  dismiss: [];
}>();

const settingsSectionCookie = useCookie<string>('tracker-settings-last-section', {
  default: () => 'appearance',
  sameSite: 'lax',
  maxAge: 60 * 60 * 24 * 365
});
const activeSection = normalizeOptionsSectionId(settingsSectionCookie.value);
</script>

<template>
  <div
    class="options-modal-loading fixed inset-0 z-[300] cursor-pointer"
    role="status"
    aria-live="polite"
    aria-label="Opening settings"
    @click.self="emit('dismiss')"
  >
    <section
      :class="['fixed left-1/2 top-1/2 flex -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-xl bg-[color:var(--habit-modal-flat-bg)] shadow-2xl cursor-default', OPTIONS_MODAL_SIZE_CLASS]"
      aria-busy="true"
      @click.stop
    >
      <header class="relative flex h-16 shrink-0 items-center justify-center border-b border-default/70 bg-default/95 px-4 sm:px-5">
        <h2 class="truncate text-center font-display text-lg font-semibold text-highlighted sm:text-xl">Settings</h2>
        <div class="absolute right-4 top-1/2 -translate-y-1/2 sm:right-5">
          <UButton
            class="mobile-icon-button mobile-icon-button--close"
            color="error"
            variant="soft"
            square
            icon="i-lucide-x"
            aria-label="Close Settings"
            @click="emit('dismiss')"
          />
        </div>
      </header>

      <div class="flex min-h-0 flex-1">
        <nav class="flex h-full w-max shrink-0 flex-col overflow-hidden border-r border-default/70 bg-muted/30 px-6 py-4 dark:bg-muted/10" aria-hidden="true">
          <div
            v-for="(group, groupIndex) in OPTIONS_NAV_GROUPS"
            :key="group.label"
            :class="groupIndex > 0 ? 'pt-6' : 'pt-2'"
          >
            <div class="px-3 pb-2.5 text-xs font-semibold uppercase tracking-widest text-muted">{{ group.label }}</div>
            <div class="space-y-1">
              <div
                v-for="item in group.items"
                :key="item.id"
                :class="[
                  'flex items-center gap-2.5 whitespace-nowrap rounded-lg px-4 py-2 text-xs font-semibold uppercase tracking-widest',
                  activeSection === item.id ? 'bg-muted text-default' : 'text-muted'
                ]"
              >
                <UIcon :name="item.icon" class="size-4 shrink-0" />
                <span>{{ item.label }}</span>
              </div>
            </div>
          </div>
        </nav>

        <div class="grid min-w-0 flex-1 place-items-center p-6 text-center sm:p-8">
          <div class="flex flex-col items-center gap-3">
            <span class="size-7 animate-spin rounded-full border-2 border-default border-t-primary motion-reduce:animate-none" aria-hidden="true" />
            <p class="font-display text-sm font-semibold text-highlighted">Opening settings…</p>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.options-modal-loading {
  background: var(--app-modal-overlay-bg);
  backdrop-filter: blur(var(--app-modal-overlay-blur));
  -webkit-backdrop-filter: blur(var(--app-modal-overlay-blur));
}
</style>
