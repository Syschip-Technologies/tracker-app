<script setup lang="ts">
const account = useAccountData()
const billing = useBilling()
const { isDemoMode } = useDemoMode()
const { isNative } = useMobileShellRuntime()
const otp = ref('')
const confirmation = ref('')
const subscriptionAcknowledged = ref(false)
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollDelayMs = 5000
let appStateListener: { remove: () => Promise<void> } | null = null
let disposed = false

const stateLabel = computed(() => ({
  queued: 'Queued', preparing: 'Preparing', ready: 'Ready to download',
  failed: 'Could not prepare export', expired: 'Expired'
})[account.exportStatus.value?.state ?? 'queued'])
const subscriptionSources = computed(() => [...new Set(
  billing.status.value?.subscriptions.map(subscription => subscription.source) ?? []
)])
const subscriptionLabel = (source: string) => source === 'apple' ? 'Apple'
  : source === 'google' ? 'Google Play' : 'Paddle'

const formatBytes = (value: number | null | undefined) => {
  if (value == null) return ''
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

const schedulePoll = () => {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
  if (disposed || !['queued', 'preparing'].includes(account.exportStatus.value?.state || '') || !import.meta.client) return
  pollTimer = setTimeout(async () => {
    pollTimer = null
    if (disposed) return
    if (document.visibilityState === 'visible') await account.refresh()
    if (disposed) return
    pollDelayMs = Math.min(30000, Math.round(pollDelayMs * 1.6))
    schedulePoll()
  }, pollDelayMs)
}
const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible') pollDelayMs = 5000
  schedulePoll()
}

watch(() => account.exportStatus.value?.state, () => {
  pollDelayMs = 5000
  schedulePoll()
}, { immediate: true })
onMounted(async () => {
  disposed = false
  document.addEventListener('visibilitychange', handleVisibilityChange)
  if (!isDemoMode.value && !billing.status.value) void billing.fetchStatus().catch(() => undefined)
  if (isNative.value) {
    const { App } = await import('@capacitor/app')
    if (disposed) return
    const listener = await App.addListener('appStateChange', ({ isActive }) => {
      if (isActive) void account.refresh()
    })
    if (disposed) await listener.remove()
    else appStateListener = listener
  }
})
onBeforeUnmount(() => {
  disposed = true
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
  document.removeEventListener('visibilitychange', handleVisibilityChange)
  void appStateListener?.remove()
  appStateListener = null
})

const verifyCode = async () => {
  if (await account.verifyDeletionCode(otp.value.trim())) confirmation.value = ''
}
const cancelDeletion = () => {
  account.cancelDeletionVerification()
  otp.value = ''
  confirmation.value = ''
}
</script>

<template>
  <div class="space-y-6">
    <section class="space-y-4 rounded-xl border border-[var(--ui-border)] bg-[var(--ui-bg)] p-4 sm:p-5">
      <div class="flex items-start gap-3">
        <UIcon name="i-lucide-package-open" class="mt-0.5 size-5 shrink-0 text-primary" aria-hidden="true" />
        <div class="min-w-0 flex-1 space-y-1">
          <h2 class="font-display text-base font-semibold text-highlighted">Export your data</h2>
          <p class="text-sm leading-relaxed text-muted">
            Get one ZIP containing portable JSON, a readable journal, and the original media files still stored for your account. It includes saved history, not unsaved drafts or pending uploads.
          </p>
          <p class="text-xs leading-relaxed text-muted">
            Older photos may reflect a format conversion made when they were uploaded. New source files are preserved, including metadata they contain. A completed export is available for seven days.
          </p>
        </div>
      </div>

      <USkeleton v-if="account.pending.value" class="h-16 w-full" />
      <div v-else-if="account.exportStatus.value" class="rounded-lg border border-[var(--ui-border)] bg-[var(--ui-bg-elevated)] p-3.5">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <strong class="text-sm text-highlighted">{{ stateLabel }}</strong>
          <span v-if="account.exportStatus.value.archiveBytes" class="text-xs text-muted">{{ formatBytes(account.exportStatus.value.archiveBytes) }}</span>
        </div>
        <p v-if="account.exportStatus.value.snapshotAt" class="mt-1 text-xs text-muted">
          Snapshot {{ account.exportStatus.value.snapshotAt.slice(0, 10) }}
          <template v-if="account.exportStatus.value.expiresAt"> · expires {{ account.exportStatus.value.expiresAt.slice(0, 10) }}</template>
        </p>
        <UProgress
          v-if="account.exportStatus.value.state === 'preparing' && account.exportStatus.value.totalBytes"
          class="mt-3"
          :model-value="Math.min(100, Math.round(account.exportStatus.value.progressBytes / account.exportStatus.value.totalBytes * 100))"
        />
        <p v-if="account.exportStatus.value.errorCode" class="mt-2 text-xs text-muted">
          {{ account.exportStatus.value.errorCode === 'account_changed'
            ? 'Your data changed while the export was being prepared. Try again when you have finished editing.'
            : 'Your saved data was not changed. You can retry the export.' }}
        </p>
      </div>

      <div class="flex flex-wrap gap-2">
        <UButton
          v-if="account.exportStatus.value?.state === 'ready'"
          color="primary" icon="i-lucide-download" :loading="account.busy.value"
          @click="account.downloadExport"
        >{{ isNative ? 'Download on web' : 'Download ZIP' }}</UButton>
        <UButton
          v-else-if="account.exportStatus.value?.retryable"
          color="neutral" variant="outline" icon="i-lucide-refresh-cw" :loading="account.busy.value"
          @click="account.retryExport"
        >Retry export</UButton>
        <UButton
          v-else
          color="primary" icon="i-lucide-package-plus" :loading="account.busy.value"
          :disabled="isDemoMode || ['queued', 'preparing'].includes(account.exportStatus.value?.state || '')"
          @click="account.requestExport"
        >{{ account.exportStatus.value?.state === 'expired' ? 'Create a new export' : 'Create export' }}</UButton>
        <UButton
          v-if="account.availableExport.value"
          color="neutral" variant="outline" icon="i-lucide-download"
          @click="account.downloadAvailableExport"
        >{{ isNative ? 'Previous export on web' : 'Download previous ZIP' }}</UButton>
      </div>
      <p v-if="isNative" class="text-xs leading-relaxed text-muted">Large downloads open the secure web account page in your browser. You may need to sign in there.</p>
      <p v-if="isDemoMode" class="text-xs text-muted">Data export and account deletion are unavailable in demo mode.</p>
    </section>

    <section class="space-y-4 rounded-xl border border-error/35 bg-error/5 p-4 sm:p-5">
      <div class="space-y-1">
        <h2 class="font-display text-base font-semibold text-error">Delete account</h2>
        <p class="text-sm leading-relaxed text-muted">
          This permanently removes your journal, habits, My Story, media, settings, and app account. You can create an export first, but it is not required.
        </p>
        <p class="text-xs leading-relaxed text-muted">
          Deleting All My Days does not automatically cancel an Apple App Store, Google Play, or Paddle subscription. Manage active subscriptions in Plan &amp; Usage or with the purchasing provider before deleting if needed.
        </p>
      </div>

      <UAlert
        v-if="['queued', 'preparing'].includes(account.exportStatus.value?.state || '')"
        color="warning" variant="soft" title="Your export is still being prepared"
        description="For the best chance of keeping a copy, wait until it is ready and download it before deleting. You can still continue now; deletion will cancel the export."
      />
      <UAlert
        v-else-if="account.exportStatus.value?.state === 'ready' || account.availableExport.value"
        color="info" variant="soft" title="Download and check your export first"
        description="Deleting your account immediately disables every existing export link. A file you already saved to your device is not removed."
      />

      <div v-if="!isDemoMode" class="space-y-2 rounded-lg border border-error/20 bg-[var(--ui-bg)] p-3">
        <p v-if="billing.isLoading.value && !billing.status.value" class="text-xs text-muted">Checking subscription sources…</p>
        <template v-else-if="subscriptionSources.length">
          <p class="text-xs leading-relaxed text-muted">Active subscription records were found. Manage each purchasing source before deleting if you want billing to stop.</p>
          <div class="flex flex-wrap gap-2">
            <UButton
              v-for="source in subscriptionSources" :key="source" size="sm"
              color="neutral" variant="outline" @click="billing.manageSubscription(source)"
            >Manage {{ subscriptionLabel(source) }}</UButton>
          </div>
        </template>
        <p v-else-if="!billing.status.value" class="text-xs leading-relaxed text-muted">
          Subscription status could not be verified. Check Apple Subscriptions, Google Play Subscriptions, and any Paddle receipt before deleting. This does not prevent account deletion.
        </p>
        <p v-if="billing.error.value" class="text-xs leading-relaxed text-muted">{{ billing.error.value }}</p>
        <UCheckbox
          v-model="subscriptionAcknowledged"
          label="I understand that deleting my account does not cancel subscriptions or issue refunds."
        />
      </div>

      <UButton
        v-if="!account.challenge.value"
        color="error" variant="outline" icon="i-lucide-mail-check"
        :loading="account.busy.value" :disabled="isDemoMode || !subscriptionAcknowledged"
        @click="account.startDeletionVerification"
      >Email me a verification code</UButton>

      <div v-else-if="!account.deletionProof.value" class="max-w-sm space-y-3">
        <UFormField label="Verification code" help="Use the code sent to your verified account email.">
          <UInput v-model="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" class="w-full" />
        </UFormField>
        <div class="flex flex-wrap gap-2">
          <UButton color="error" :loading="account.busy.value" :disabled="otp.trim().length < 6" @click="verifyCode">Verify code</UButton>
          <UButton color="neutral" variant="ghost" :disabled="account.busy.value" @click="account.startDeletionVerification">Send a new code</UButton>
          <UButton color="neutral" variant="ghost" :disabled="account.busy.value" @click="cancelDeletion">Cancel</UButton>
        </div>
      </div>

      <div v-else class="max-w-lg space-y-3">
        <UAlert color="error" variant="soft" title="This is the final confirmation" description="Deletion starts immediately and cannot be undone. Existing export links stop working." />
        <UFormField label="Type DELETE to confirm">
          <UInput v-model="confirmation" autocomplete="off" class="w-full max-w-xs" />
        </UFormField>
        <UButton
          color="error" icon="i-lucide-trash-2" :loading="account.busy.value"
          :disabled="confirmation !== 'DELETE'" @click="account.permanentlyDelete(confirmation)"
        >Permanently delete account</UButton>
        <UButton color="neutral" variant="ghost" :disabled="account.busy.value" @click="cancelDeletion">Cancel</UButton>
      </div>
    </section>

    <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
  </div>
</template>
