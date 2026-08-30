<script setup lang="ts">
definePageMeta({ appView: 'settings' })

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
  <MobileScrollSurface :padded="false" class="mobile-settings-scroll-viewport">
    <div class="min-h-full flex flex-col px-[var(--mobile-page-x)] pb-7 pt-2.5 [&_.mobile-section-label]:text-center max-[370px]:[--mobile-page-x:14px] gap-5 [&_.mobile-row-icon]:h-[34px] [&_.mobile-row-icon]:w-6 [&_.mobile-row-icon]:rounded-none [&_.mobile-row-icon]:border-0 [&_.mobile-row-icon]:bg-transparent">
      <MobileSettingsHeader title="Settings" />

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
        <MobileListRow title="Appearance" description="Theme, palette and type" icon="i-lucide-paintbrush-vertical" @click="navigateTo(destination('/app/settings/appearance'))" />
        <MobileListRow title="Journal" description="Reading, week start and statuses" icon="i-lucide-notebook-pen" @click="navigateTo(destination('/app/settings/journal'))" />
        <MobileListRow title="Habits" description="Progress, streaks and sections" icon="i-lucide-circle-check-big" @click="navigateTo(destination('/app/settings/habits'))" />
        <MobileListRow title="My Story" description="Life progress and descriptions" icon="ri:signpost-line" @click="navigateTo(destination('/app/settings/story'))" />
      </MobileRowGroup>

      <MobileRowGroup label="Account">
        <MobileListRow v-if="showNotifications" title="Notifications" description="Push permission and device status" icon="i-lucide-bell" @click="navigateTo(destination('/app/settings/notifications'))" />
        <MobileListRow :title="isDemoMode ? 'Exit Demo' : 'Sign Out'" icon="i-lucide-log-out" destructive :trailing-icon="false" @click="signOutConfirmOpen = true" />
      </MobileRowGroup>
    </div>
  </MobileScrollSurface>

  <UModal
    v-model:open="signOutConfirmOpen"
    :title="isDemoMode ? 'Exit demo?' : 'Sign out?'"
    :description="isDemoMode ? 'Return to the sign-in screen and leave sample data behind.' : 'You will need to sign in again to access your days.'"
    :ui="{ content: 'w-[calc(100vw-2rem)] max-w-sm rounded-lg' }"
  >
    <template #footer>
      <div class="flex w-full justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="signOutConfirmOpen = false">Cancel</UButton>
        <UButton :color="isDemoMode ? 'primary' : 'error'" variant="solid" :loading="isDemoMode ? exitingDemo : signingOut" @click="confirmSignOut">
          {{ isDemoMode ? 'Exit Demo' : 'Sign Out' }}
        </UButton>
      </div>
    </template>
  </UModal>
</template>
