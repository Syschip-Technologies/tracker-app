<script setup lang="ts">
definePageMeta({ appView: 'settings' })

const route = useRoute()
const user = useSupabaseUser()
const { displayName } = useUserPreferences()
const { isDemoMode, exitDemo, exitingDemo } = useDemoMode()
const { signOut, signingOut } = useSignOut()
const { isNative, isPreview } = useMobileShellRuntime()
const signOutConfirmOpen = ref(false)

const destination = (path: string) => route.query.mobileShell === '1'
  ? { path, query: { mobileShell: '1' } }
  : path

const email = computed(() => String(user.value?.email || (isDemoMode.value ? 'Exploring with sample data' : '')))
const accountName = computed(() => {
  if (displayName.value) return displayName.value
  const metadata = user.value?.user_metadata as Record<string, unknown> | undefined
  const candidate = String(metadata?.full_name || metadata?.name || '').trim()
  if (candidate) return candidate
  return email.value.includes('@') ? email.value.split('@')[0] : (isDemoMode.value ? 'Demo profile' : 'Your profile')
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
  <MobileScrollSurface :padded="false">
    <div class="mobile-settings-page mobile-settings-root">
      <MobileSettingsHeader title="Settings" />

      <UButton
        :to="destination('/app/settings/profile')"
        color="neutral"
        variant="ghost"
        class="mobile-settings-profile-card"
      >
        <span class="mobile-settings-avatar" aria-hidden="true">{{ initial }}</span>
        <span class="min-w-0 flex-1 text-left">
          <strong>{{ accountName }}</strong>
          <span>{{ email }}</span>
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
        <MobileListRow title="Profile" description="Name, birth date and lifespan" icon="i-lucide-user-round" @click="navigateTo(destination('/app/settings/profile'))" />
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
