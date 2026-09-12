<script setup lang="ts">
import { appIcons } from '~/utils/appIcons'
definePageMeta({
  appView: 'settings',
  middleware: 'mobile-only'
})

const route = useRoute()
const user = useSupabaseUser()
const { displayName } = useUserPreferences()
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode()
const { signOut, signingOut } = useSignOut()
const { isNative, isPreview } = useMobileShellRuntime()
const signOutConfirmOpen = ref(false)
useMobileOverlayBack(signOutConfirmOpen, () => { signOutConfirmOpen.value = false })

const destination = (path: string) => route.query.mobileShell === '1'
  ? { path, query: { mobileShell: '1' } }
  : path

const email = computed(() => String(user.value?.email || (isDemoMode.value ? 'Exploring with sample data' : '')))
const accountName = computed(() => {
  if (displayName.value) return displayName.value
  return resolveAccountDisplayName(user.value, isDemoMode.value ? 'Demo profile' : 'Your profile')
})
const initial = computed(() => accountName.value.trim().charAt(0).toLocaleUpperCase() || 'A')
const showNotifications = computed(() => isNative.value || isPreview.value)

const confirmSignOut = async () => {
  if (isDemoMode.value) await exitDemo()
  else await signOut()
  signOutConfirmOpen.value = false
}
</script>

<template>
  <div class="mobile-settings-page flex min-h-0 flex-col">
    <MobileSettingsHeader title="Settings" />
    <MobileScrollSurface :padded="false" class="min-h-0 flex-1">
      <div class="flex min-h-full flex-col gap-5 px-[var(--mobile-page-x)] pb-7 pt-4 [&_.mobile-section-label]:text-center">

      <UButton
        :to="destination('/app/settings/profile')"
        color="neutral"
        variant="ghost"
        class="min-h-[74px] w-full gap-3 rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-3.5 py-[11px] text-[var(--mobile-ledger-heading)] shadow-[var(--mobile-ledger-shadow)]"
      >
        <span class="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ui-primary)] font-display text-[17px] font-extrabold text-[var(--ui-primary-foreground)] shadow-[0_8px_18px_-12px_color-mix(in_srgb,var(--ui-primary)_70%,transparent)]" aria-hidden="true">{{ initial }}</span>
        <span class="min-w-0 flex-1 text-left">
          <strong class="block truncate text-[15px] font-bold leading-tight">{{ accountName }}</strong>
          <span class="mt-0.5 block truncate text-xs font-medium text-[var(--mobile-ledger-muted)]">{{ email }}</span>
        </span>
        <UIcon name="i-lucide-chevron-right" class="size-4 text-muted" aria-hidden="true" />
      </UButton>

      <MobileRowGroup label="Customise">
        <MobileListRow title="Appearance" icon="i-lucide-paintbrush-vertical" icon-style="plain" :to="destination('/app/settings/appearance')" />
        <MobileListRow title="Journal" :icon="appIcons.journal" icon-style="plain" :to="destination('/app/settings/journal')" />
        <MobileListRow title="Habits" :icon="appIcons.habits" icon-style="plain" :to="destination('/app/settings/habits')" />
        <MobileListRow title="My Story" :icon="appIcons.story" icon-style="plain" :to="destination('/app/settings/story')" />
      </MobileRowGroup>

      <MobileRowGroup label="Account">
        <MobileListRow title="Plan & Usage" icon="i-lucide-sparkles" icon-style="plain" :to="destination('/app/settings/billing')" />
        <MobileListRow title="Your data and account" icon="i-lucide-database" icon-style="plain" :to="destination('/app/settings/data')" />
        <MobileListRow title="Reminders" icon="i-lucide-clock" icon-style="plain" :to="destination('/app/settings/reminders')" />
        <MobileListRow v-if="showNotifications" title="Notifications" icon="i-lucide-bell" icon-style="plain" :to="destination('/app/settings/notifications')" />
        <MobileListRow :title="isDemoMode ? 'Exit demo' : 'Sign out'" icon="i-lucide-log-out" icon-style="plain" destructive :trailing-icon="false" @click="signOutConfirmOpen = true" />
      </MobileRowGroup>
      </div>
    </MobileScrollSurface>
    <MobileConfirmDialog
      v-model:open="signOutConfirmOpen"
      :title="isDemoMode ? 'Exit demo?' : 'Sign out?'"
      :description="isDemoMode ? 'Return to the sign-in screen and leave sample data behind.' : 'You will need to sign in again to access your days.'"
      :confirm-label="isDemoMode ? 'Exit demo' : 'Sign out'"
      confirm-icon="i-lucide-log-out"
      :confirm-color="isDemoMode ? 'primary' : 'error'"
      :loading="isDemoMode ? exitingDemo : signingOut"
      @confirm="confirmSignOut"
    />
  </div>
</template>
