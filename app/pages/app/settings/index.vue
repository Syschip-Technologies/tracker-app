<script setup lang="ts">
import { OPTIONS_NAV_GROUPS, mobileSettingsSectionPath } from '~/utils/optionsModal'
definePageMeta({
  appView: 'settings',
  middleware: 'mobile-only'
})

const route = useRoute()
const user = useSupabaseUser()
const { displayName } = useUserPreferences()
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode()
const { signOut, signingOut } = useSignOut()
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

      <div
        class="flex min-h-[74px] w-full items-center gap-3 rounded-[var(--mobile-surface-radius)] border border-[var(--mobile-ledger-border)] bg-[var(--mobile-ledger-card)] px-3.5 py-[11px] text-[var(--mobile-ledger-heading)] shadow-[var(--mobile-ledger-shadow)]"
      >
        <span class="inline-flex size-11 shrink-0 items-center justify-center rounded-full bg-[var(--ui-primary)] font-display text-[17px] font-extrabold text-[var(--ui-primary-foreground)] shadow-[0_8px_18px_-12px_color-mix(in_srgb,var(--ui-primary)_70%,transparent)]" aria-hidden="true">{{ initial }}</span>
        <span class="min-w-0 flex-1 text-left">
          <strong class="block truncate text-[15px] font-bold leading-tight">{{ accountName }}</strong>
          <span class="mt-0.5 block truncate text-xs font-medium text-[var(--mobile-ledger-muted)]">{{ email }}</span>
        </span>
      </div>

      <MobileRowGroup v-for="group in OPTIONS_NAV_GROUPS" :key="group.label" :label="group.label">
        <MobileListRow
          v-for="item in group.items"
          :key="item.id"
          :title="item.label"
          :icon="item.icon"
          icon-style="plain"
          :to="destination(mobileSettingsSectionPath(item.id))"
        />
      </MobileRowGroup>

      <MobileRowGroup label="Session">
        <MobileListRow
          :title="isDemoMode ? 'Exit demo' : 'Sign out'"
          icon="i-lucide-log-out"
          icon-style="plain"
          destructive
          :disabled="signingOut || exitingDemo"
          :trailing-icon="false"
          @click="signOutConfirmOpen = true"
        />
      </MobileRowGroup>
      </div>
    </MobileScrollSurface>
    <MobileConfirmDialog
      v-model:open="signOutConfirmOpen"
      :title="isDemoMode ? 'Exit demo?' : 'Sign out?'"
      :description="isDemoMode ? 'Return to the sign-in screen and leave sample data behind.' : 'You will need to sign in again to access All My Days.'"
      :confirm-label="isDemoMode ? 'Exit demo' : 'Sign out'"
      confirm-icon="i-lucide-log-out"
      :confirm-color="isDemoMode ? 'primary' : 'error'"
      :loading="isDemoMode ? exitingDemo : signingOut"
      @confirm="confirmSignOut"
    />
  </div>
</template>
