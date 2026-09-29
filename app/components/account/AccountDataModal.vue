<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'

const props = defineProps<{ open: boolean }>()
const emit = defineEmits<{ close: []; 'after:leave': [] }>()
const account = useAccountData()
const billing = useBilling()
const { isDemoMode } = useDemoMode()
const { isNative, useMobileShell } = useMobileShellRuntime()
const [DefineContent, Content] = createReusableTemplate()

const view = ref<'overview' | 'delete'>('overview')
const otp = ref('')
const confirmation = ref('')
const subscriptionAcknowledged = ref(false)
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollDelayMs = 5000
let appStateListener: { remove: () => Promise<void> } | null = null
let disposed = false

const title = computed(() => view.value === 'delete' ? 'Delete account' : 'Your data and account')
const deletionStage = computed(() => !account.challenge.value
  ? 'explain'
  : account.deletionProof.value ? 'confirm' : 'verify')
const subscriptionSources = computed(() => [...new Set(
  billing.status.value?.subscriptions.map(subscription => subscription.source) ?? []
)])
const subscriptionLabel = (source: string) => source === 'apple' ? 'Apple'
  : source === 'google' ? 'Google Play' : 'Paddle'
const exportInProgress = computed(() => ['queued', 'preparing'].includes(account.exportStatus.value?.state || ''))
const exportAvailable = computed(() => account.exportStatus.value?.state === 'ready' || Boolean(account.availableExport.value))
const exportStatusUnavailable = computed(() => (
  Boolean(account.statusError.value)
  && !account.exportStatus.value
  && !account.availableExport.value
))

const formatExportDate = (value: string | null | undefined) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC'
  }).format(date)
}

const formatBytes = (value: number | null | undefined) => {
  if (value == null) return ''
  if (value < 1024 * 1024) return `${Math.max(1, Math.round(value / 1024))} KB`
  if (value < 1024 * 1024 * 1024) return `${(value / (1024 * 1024)).toFixed(1)} MB`
  return `${(value / (1024 * 1024 * 1024)).toFixed(1)} GB`
}

const exportProgressPercent = computed(() => {
  const status = account.exportStatus.value
  if (status?.state !== 'preparing' || !status.totalBytes) return null
  return Math.min(99, Math.max(0, Math.round(status.progressBytes / status.totalBytes * 100)))
})

type ExportStatusTone = 'neutral' | 'primary' | 'success' | 'warning' | 'error'
type ExportStatusPresentation = {
  title: string
  description: string
  icon: string
  tone: ExportStatusTone
  busy?: boolean
}

const exportStatusPresentation = computed<ExportStatusPresentation>(() => {
  if (account.initialStatusPending.value) return {
    title: 'Checking export status',
    description: 'This should only take a moment.',
    icon: 'i-lucide-circle-dashed',
    tone: 'primary',
    busy: true
  }
  if (exportStatusUnavailable.value) return {
    title: 'Export status unavailable',
    description: 'Your saved data is unchanged. Check your connection and try again.',
    icon: 'i-lucide-cloud-off',
    tone: 'warning'
  }

  const status = account.exportStatus.value
  if (!status) return {
    title: 'No export requested',
    description: 'Create one whenever you want a portable copy of your saved data.',
    icon: 'i-lucide-archive',
    tone: 'neutral'
  }
  if (status.state === 'queued') return {
    title: 'Your export is being prepared',
    description: 'Your request is in line. You can close this screen and check back later.',
    icon: 'i-lucide-circle-dashed',
    tone: 'primary',
    busy: true
  }
  if (status.state === 'preparing') {
    const title = status.phase === 'snapshot'
      ? 'Collecting your saved data'
      : status.phase === 'archive'
        ? 'Packaging your export'
        : 'Finishing your export'
    return {
      title,
      description: 'You can close this screen and check back later.',
      icon: 'i-lucide-circle-dashed',
      tone: 'primary',
      busy: true
    }
  }
  if (status.state === 'ready') {
    const expiry = formatExportDate(status.expiresAt)
    return {
      title: 'Your export is ready',
      description: expiry ? `Download it by ${expiry}.` : 'Download it while it is available.',
      icon: 'i-lucide-circle-check',
      tone: 'success'
    }
  }
  if (status.state === 'failed') return {
    title: 'We couldn’t prepare this export',
    description: status.errorCode === 'account_changed'
      ? 'Your data changed while it was being prepared. Try again after you finish editing.'
      : 'Your saved data is unchanged, and it is safe to try again.',
    icon: 'i-lucide-circle-alert',
    tone: 'error'
  }
  return {
    title: 'This export has expired',
    description: 'Create a new export when you are ready to download it.',
    icon: 'i-lucide-clock-3',
    tone: 'warning'
  }
})

const exportStatusMetadata = computed(() => {
  const status = account.exportStatus.value
  if (!status) return []
  const metadata: string[] = []
  if (status.archiveBytes) metadata.push(formatBytes(status.archiveBytes))
  const snapshot = formatExportDate(status.snapshotAt)
  if (snapshot && status.state !== 'queued') metadata.push(`Data saved by ${snapshot}`)
  return metadata
})

const resetDeletionFlow = () => {
  account.cancelDeletionVerification()
  otp.value = ''
  confirmation.value = ''
  subscriptionAcknowledged.value = false
}

const openDeletion = () => {
  account.clearError()
  view.value = 'delete'
  if (!isDemoMode.value && !billing.status.value) void billing.fetchStatus().catch(() => undefined)
}

const returnToOverview = () => {
  if (account.busy.value) return
  resetDeletionFlow()
  view.value = 'overview'
}

const requestClose = () => {
  if (account.busy.value) return
  emit('close')
}

const afterLeave = () => {
  resetDeletionFlow()
  view.value = 'overview'
  emit('after:leave')
}

const startDeletionVerification = async () => {
  if (!subscriptionAcknowledged.value) return
  await account.startDeletionVerification()
}

const verifyCode = async () => {
  if (account.busy.value || otp.value.trim().length < 6) return
  if (await account.verifyDeletionCode(otp.value.trim())) confirmation.value = ''
}

const resendCode = async () => {
  if (account.busy.value) return
  otp.value = ''
  await account.startDeletionVerification()
}

const schedulePoll = () => {
  if (pollTimer) clearTimeout(pollTimer)
  pollTimer = null
  if (disposed || !props.open || !exportInProgress.value || !import.meta.client) return
  pollTimer = setTimeout(async () => {
    pollTimer = null
    if (disposed || !props.open) return
    if (document.visibilityState === 'visible' && !account.busy.value) await account.refresh()
    pollDelayMs = Math.min(30000, Math.round(pollDelayMs * 1.6))
    schedulePoll()
  }, pollDelayMs)
}

const handleVisibilityChange = () => {
  if (document.visibilityState === 'visible') {
    pollDelayMs = 5000
    if (props.open && !account.busy.value) void account.refresh()
  }
  schedulePoll()
}

watch(() => [props.open, account.exportStatus.value?.state] as const, () => {
  pollDelayMs = 5000
  schedulePoll()
}, { immediate: true })

watch(
  () => [account.exportStatus.value?.id, account.exportStatus.value?.state] as const,
  ([id, state], [previousId, previousState]) => {
    if (view.value === 'overview' && id && state !== 'failed' && (id !== previousId || state !== previousState)) {
      account.clearError()
    }
  }
)

onMounted(async () => {
  document.addEventListener('visibilitychange', handleVisibilityChange)
  if (isNative.value) {
    const { App } = await import('@capacitor/app')
    if (disposed) return
    const listener = await App.addListener('appStateChange', ({ isActive }) => {
      if (!disposed && isActive && props.open && !account.busy.value) void account.refresh()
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
</script>

<template>
  <DefineContent>
    <div
      class="mx-auto w-full"
      :class="useMobileShell
        ? 'max-w-2xl space-y-5 px-[var(--mobile-page-x)] py-5'
        : 'max-w-3xl space-y-6 px-5 py-5 sm:px-6 sm:py-6'"
    >
      <template v-if="view === 'overview'">
        <section class="border-b border-default/60 pb-5" aria-labelledby="account-export-title">
          <div
            class="grid gap-4"
            :class="useMobileShell ? '' : 'md:grid-cols-[minmax(0,1fr)_minmax(15rem,0.82fr)] md:gap-x-6 md:gap-y-5'"
          >
            <div
              class="flex items-start gap-3"
              :class="useMobileShell ? '' : 'md:col-start-1 md:row-start-1'"
            >
              <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                <UIcon name="i-lucide-package-open" class="size-4.5" aria-hidden="true" />
              </div>
              <div class="min-w-0 flex-1">
                <h3 id="account-export-title" class="font-display text-base font-semibold text-highlighted">Export your data</h3>
                <p class="mt-1 text-sm leading-relaxed text-muted">
                  Download one ZIP with portable JSON, a readable journal, and your original stored media.
                </p>
              </div>
            </div>

            <aside
              class="p-4"
              :class="useMobileShell
                ? 'rounded-[var(--mobile-surface-radius)] border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]'
                : 'rounded-lg border border-default/70 bg-elevated/40 md:col-start-2 md:row-span-2 md:row-start-1'"
              aria-labelledby="account-export-status-title"
            >
              <p class="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted">Export status</p>
              <div class="mt-2.5 flex items-start gap-3" role="status" aria-live="polite" aria-atomic="true">
                <span
                  class="grid size-8 shrink-0 place-items-center rounded-full"
                  :class="exportStatusPresentation.tone === 'success'
                    ? 'bg-success/10 text-success'
                    : exportStatusPresentation.tone === 'error'
                      ? 'bg-error/10 text-error'
                      : exportStatusPresentation.tone === 'warning'
                        ? 'bg-warning/10 text-warning'
                        : exportStatusPresentation.tone === 'primary'
                          ? 'bg-primary/10 text-primary'
                          : 'bg-muted text-muted'"
                >
                  <span
                    class="inline-flex size-4 items-center justify-center"
                    :class="exportStatusPresentation.busy ? 'animate-[spin_0.8s_linear_infinite] motion-reduce:animate-none' : ''"
                    aria-hidden="true"
                  >
                    <UIcon :name="exportStatusPresentation.icon" class="size-4" />
                  </span>
                </span>
                <div class="min-w-0">
                  <h4 id="account-export-status-title" class="text-sm font-semibold leading-snug text-highlighted">
                    {{ exportStatusPresentation.title }}
                  </h4>
                  <p class="mt-1 text-xs leading-relaxed text-muted">{{ exportStatusPresentation.description }}</p>
                </div>
              </div>
              <UProgress
                v-if="exportProgressPercent !== null"
                class="mt-3"
                :model-value="exportProgressPercent"
                size="xs"
                aria-label="Export preparation progress"
              />
              <p v-if="exportStatusMetadata.length" class="mt-3 text-[11px] leading-relaxed text-muted">
                {{ exportStatusMetadata.join(' · ') }}
              </p>
              <UButton
                v-if="exportStatusUnavailable"
                class="mt-3"
                color="neutral"
                variant="outline"
                size="sm"
                icon="i-lucide-refresh-cw"
                :disabled="account.busy.value"
                @click="account.refresh()"
              >Check again</UButton>
            </aside>

            <div
              class="space-y-3"
              :class="useMobileShell ? '' : 'md:col-start-1 md:row-start-2'"
            >
              <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
              <div class="flex flex-wrap gap-2">
                <UButton
                  v-if="account.exportStatus.value?.state === 'ready'"
                  color="primary" icon="i-lucide-download"
                  :disabled="account.busy.value"
                  @click="account.downloadExport"
                >{{ isNative ? 'Download on web' : 'Download ZIP' }}</UButton>
                <UButton
                  v-else-if="account.exportStatus.value?.retryable"
                  color="primary" variant="solid" icon="i-lucide-refresh-cw"
                  :loading="account.operation.value === 'retry-export'"
                  @click="account.retryExport"
                >Try again</UButton>
                <UButton
                  v-else
                  color="primary" icon="i-lucide-package-plus"
                  :loading="account.operation.value === 'request-export'"
                  :disabled="isDemoMode || exportInProgress || account.initialStatusPending.value || exportStatusUnavailable"
                  @click="account.requestExport"
                >{{ account.exportStatus.value?.state === 'expired' ? 'Create a new export' : 'Create export' }}</UButton>
                <UButton
                  v-if="account.availableExport.value"
                  color="neutral" variant="outline" icon="i-lucide-download"
                  :disabled="account.busy.value"
                  @click="account.downloadAvailableExport"
                >{{ isNative ? 'Previous export on web' : 'Download previous ZIP' }}</UButton>
              </div>
            </div>
          </div>
        </section>

        <section class="space-y-4" aria-labelledby="account-delete-entry-title">
          <div class="flex items-start gap-3">
            <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-error/10 text-error">
              <UIcon name="i-lucide-trash-2" class="size-4.5" aria-hidden="true" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 id="account-delete-entry-title" class="font-display text-base font-semibold text-error">Delete account</h3>
              <p class="mt-1 text-sm leading-relaxed text-muted">
                Permanently remove your All My Days account and all data owned by it.
              </p>
            </div>
          </div>
          <div class="flex justify-end">
            <UButton
              color="error" variant="outline" icon="i-lucide-trash-2"
              class="shrink-0"
              :disabled="isDemoMode || account.busy.value"
              @click="openDeletion"
            >Review deletion</UButton>
          </div>
        </section>
      </template>

      <template v-else>
        <section v-if="deletionStage === 'explain'" class="space-y-5" aria-labelledby="delete-explanation-title">
          <div>
            <h3 id="delete-explanation-title" class="font-display text-lg font-semibold text-highlighted">Understand what will happen</h3>
            <p class="mt-2 text-sm leading-relaxed text-muted">
              This permanently removes your journal, habits, My Story, media, settings, and app account. This cannot be undone.
            </p>
          </div>

          <UAlert
            v-if="exportInProgress"
            color="warning" variant="soft" title="Your export is still being prepared"
            description="Wait until it is ready and download it before deleting if you want to keep a copy. Deletion cancels unfinished exports."
          />
          <UAlert
            v-else-if="exportAvailable"
            color="info" variant="soft" title="Download and check your export first"
            description="Deletion immediately disables every export link. Files already saved to your device are not removed."
          />
          <div v-else class="flex items-start gap-3 rounded-lg bg-elevated/60 p-3.5 text-sm text-muted">
            <UIcon name="i-lucide-download" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p>You can return to the overview and create an export before continuing.</p>
          </div>

          <div class="space-y-3 border-y border-default/60 py-4">
            <div>
              <h4 class="text-sm font-semibold text-highlighted">Subscriptions are managed separately</h4>
              <p class="mt-1 text-xs leading-relaxed text-muted">
                Deleting All My Days does not cancel an Apple App Store, Google Play, or Paddle subscription and does not issue a refund.
              </p>
            </div>
            <p v-if="billing.isLoading.value && !billing.status.value" class="text-xs text-muted">Checking subscription sources…</p>
            <template v-else-if="subscriptionSources.length">
              <p class="text-xs leading-relaxed text-muted">Active subscription records were found. Manage each source before deleting if you want billing to stop.</p>
              <div class="flex flex-wrap gap-2">
                <UButton
                  v-for="source in subscriptionSources" :key="source" size="sm"
                  color="neutral" variant="outline" @click="billing.manageSubscription(source)"
                >Manage {{ subscriptionLabel(source) }}</UButton>
              </div>
            </template>
            <p v-else-if="!billing.status.value" class="text-xs leading-relaxed text-muted">
              Subscription status could not be verified. Check your purchasing providers before deleting; this does not prevent deletion.
            </p>
            <p v-if="billing.error.value" class="text-xs leading-relaxed text-error">{{ billing.error.value }}</p>
            <UCheckbox
              v-model="subscriptionAcknowledged"
              label="I understand that deleting my account does not cancel subscriptions or issue refunds."
            />
          </div>

          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />

          <div class="flex flex-col-reverse gap-2 sm:flex-row sm:items-center sm:justify-between">
            <UButton color="neutral" variant="ghost" icon="i-lucide-arrow-left" :disabled="account.busy.value" @click="returnToOverview">
              Review export options
            </UButton>
            <UButton
              color="error" icon="i-lucide-mail-check"
              :loading="account.operation.value === 'request-deletion-code'"
              :disabled="!subscriptionAcknowledged"
              @click="startDeletionVerification"
            >Email verification code</UButton>
          </div>
        </section>

        <section v-else-if="deletionStage === 'verify'" class="space-y-5" aria-labelledby="delete-verify-title">
          <div class="flex items-start gap-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-lg bg-error/10 text-error">
              <UIcon name="i-lucide-mail-check" class="size-4.5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <h3 id="delete-verify-title" class="font-display text-lg font-semibold text-highlighted">Check your email</h3>
              <p class="mt-1 text-sm leading-relaxed text-muted">Enter the code sent to your verified account email.</p>
            </div>
          </div>
          <UFormField label="Verification code" class="max-w-sm">
            <UInput v-model="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" autofocus class="w-full" @keydown.enter.prevent="verifyCode" />
          </UFormField>
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
          <div class="flex flex-wrap items-center gap-2">
            <UButton
              color="error"
              :loading="account.operation.value === 'verify-deletion-code'"
              :disabled="otp.trim().length < 6"
              @click="verifyCode"
            >Verify code</UButton>
            <UButton color="neutral" variant="outline" :loading="account.operation.value === 'request-deletion-code'" @click="resendCode">Send a new code</UButton>
          </div>
        </section>

        <section v-else class="space-y-5" aria-labelledby="delete-confirm-title">
          <UAlert
            color="error" variant="soft" title="This is the final confirmation"
            description="Deletion starts immediately, cannot be undone, and disables every existing export link."
          />
          <div>
            <h3 id="delete-confirm-title" class="font-display text-lg font-semibold text-highlighted">Permanently delete your account?</h3>
            <p class="mt-2 text-sm leading-relaxed text-muted">Type DELETE exactly to confirm that you understand the account and its data cannot be recovered.</p>
          </div>
          <UFormField label="Type DELETE to confirm" class="max-w-sm">
            <UInput v-model="confirmation" autocomplete="off" class="w-full" @keydown.enter.prevent="account.permanentlyDelete(confirmation)" />
          </UFormField>
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
          <UButton
            color="error" icon="i-lucide-trash-2"
            :loading="account.operation.value === 'delete-account'"
            :disabled="confirmation !== 'DELETE'"
            @click="account.permanentlyDelete(confirmation)"
          >Permanently delete account</UButton>
        </section>
      </template>
    </div>
  </DefineContent>

  <MobileFullscreenModal
    v-if="useMobileShell"
    :open="props.open"
    :title="title"
    header-tone="ledger"
    :dismissible="!account.busy.value"
    :footer-visible="false"
    :native-back="view === 'delete' ? returnToOverview : requestClose"
    @update:open="value => { if (!value) requestClose() }"
    @after:leave="afterLeave"
  >
    <template #header>
      <MobileFullscreenHeader :title="title" tone="ledger">
        <template #leading>
          <UButton
            v-if="view === 'delete'"
            color="neutral" variant="ghost" square icon="i-lucide-arrow-left"
            class="mobile-icon-button" aria-label="Back to data export"
            :disabled="account.busy.value" @click="returnToOverview"
          />
          <span v-else class="size-7" aria-hidden="true" />
        </template>
        <template #actions>
          <UButton
            color="error" variant="soft" square icon="i-lucide-x"
            class="mobile-icon-button mobile-icon-button--close" aria-label="Close account data"
            :disabled="account.busy.value" @click="requestClose"
          />
        </template>
      </MobileFullscreenHeader>
    </template>
    <Content />
  </MobileFullscreenModal>

  <UModal
    v-else
    :open="props.open"
    :title="title"
    :close="false"
    :dismissible="!account.busy.value"
    :ui="{
      overlay: 'z-[130]',
      content: 'z-[131] w-[calc(100vw-2rem)] max-w-3xl max-h-[min(85dvh,52rem)] overflow-hidden',
      header: 'border-b border-default/60 px-5 py-4 sm:px-6',
      body: 'min-h-0 overflow-y-auto overscroll-contain p-0'
    }"
    @update:open="value => { if (!value) requestClose() }"
    @after:leave="afterLeave"
  >
    <template #header>
      <div class="grid w-full grid-cols-[minmax(2.5rem,1fr)_minmax(0,auto)_minmax(2.5rem,1fr)] items-center gap-3">
        <div class="justify-self-start">
          <UButton
            v-if="view === 'delete'"
            color="neutral" variant="ghost" icon="i-lucide-arrow-left" label="Back"
            :disabled="account.busy.value" @click="returnToOverview"
          />
        </div>
        <h2 class="text-balance text-center font-display text-lg font-semibold text-highlighted">{{ title }}</h2>
        <UButton
          color="error" variant="ghost" square icon="i-lucide-x"
          class="web-close-x justify-self-end" aria-label="Close account data"
          :disabled="account.busy.value" @click="requestClose"
        />
      </div>
    </template>
    <template #body><Content /></template>
  </UModal>
</template>
