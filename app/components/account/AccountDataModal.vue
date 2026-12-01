<!--
  Invariants:
  Launch: Settings Export/Delete actions open the matching view via useAccountDataModal.launch(); the layout remounts this modal per request, so `view` reads initialView once.
  Stable title with an Export / Delete segmented switch below the header boundary; Delete uses the shared error color. Switching away from Delete clears verification; the switch is locked while a request runs.
  Export polling runs only while open on Export with an export in progress and no request running (5s backing off to 30s). Create export is disabled while a failed export is retryable, so retry happens from the status section.
  Deletion needs verification (email code, or a fresh Apple/Google sign-in for accounts using that login) plus an acknowledgment, and is blocked up front when the server reports deletion switched off. Active subscriptions are shown per source before deleting: a renewing web subscription offers "Stop renewal instead" (keeps the account; cancelling a subscription is Settings → Plan, deletion is separate). Deletion stops web renewal and ends remaining Pro time with no automatic refund; App Store / Google Play subscriptions must be cancelled in the store.
-->
<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import type { AccountDataView } from '~/composables/useAccountDataModal'

const props = withDefaults(defineProps<{ open: boolean; initialView?: AccountDataView }>(), {
  initialView: 'export'
})
const emit = defineEmits<{ close: []; 'after:leave': [] }>()
const account = useAccountData()
const billing = useBilling()
const { isNative, useMobileShell } = useMobileShellRuntime()
const [DefineContent, Content] = createReusableTemplate()
const [DefineViewSwitch, ViewSwitch] = createReusableTemplate()
const [DefineDeletionActions, DeletionActions] = createReusableTemplate()

const view = ref<AccountDataView>(props.initialView)
const viewItems = [
  { label: 'Export', value: 'export' },
  { label: 'Delete', value: 'delete' }
] as const
const otp = ref('')
const confirmation = ref('')
const subscriptionAcknowledged = ref(false)

const title = 'Your data and account'
const deletionStage = computed(() => !account.challenge.value
  ? 'explain'
  : account.deletionProof.value ? 'confirm' : 'verify')
const activeSubscriptions = computed(() => billing.status.value?.subscriptions.filter(subscription => subscription.isActive) ?? [])
// App Store and Google Play renew outside the app; web is cancelled with the account and granted Pro never renews.
const storeSubscriptions = computed(() => activeSubscriptions.value.filter((subscription): subscription is typeof subscription & { source: 'apple' | 'google' } =>
  subscription.source === 'apple' || subscription.source === 'google'))
const webSubscription = computed(() => activeSubscriptions.value.find(subscription => subscription.source === 'web') ?? null)
const storeLabel = (source: string) => source === 'apple' ? 'the App Store' : 'Google Play'
const stoppingRenewal = ref(false)
const renewalStopped = ref(false)
const acknowledgment = computed(() => activeSubscriptions.value.length
  ? 'I understand deletion ends Pro now, with no automatic refund.'
  : 'I understand my account and data will be permanently deleted.')

// The gentler path: stop paying, keep the account and data (same action as Settings → Plan).
const stopRenewalInstead = async () => {
  if (stoppingRenewal.value || account.busy.value) return
  stoppingRenewal.value = true
  try {
    await billing.cancelWebSubscription()
    if (!billing.error.value) renewalStopped.value = true
  } finally {
    stoppingRenewal.value = false
  }
}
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
  description?: string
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
    return {
      title: 'Your export is ready',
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
  if (snapshot && status.state !== 'queued') metadata.push(`Saved ${snapshot}`)
  return metadata
})
const readyExportMetadata = computed(() => {
  const status = account.exportStatus.value
  if (status?.state !== 'ready') return []

  const metadata: string[] = []
  const snapshot = formatExportDate(status.snapshotAt)
  const expiry = formatExportDate(status.expiresAt)
  const summary = [
    status.archiveBytes ? formatBytes(status.archiveBytes) : '',
    snapshot ? `Saved on ${snapshot}` : '',
  ].filter(Boolean).join('  ·  ')
  if (summary) metadata.push(summary)
  if (expiry) metadata.push(`Available till ${expiry}`)
  return metadata
})

const resetDeletionFlow = () => {
  account.cancelDeletionVerification()
  otp.value = ''
  confirmation.value = ''
  subscriptionAcknowledged.value = false
  renewalStopped.value = false
}

const loadSubscriptionSources = () => {
  if (!billing.status.value) void billing.fetchStatus().catch(() => undefined)
  void account.loadDeletionAvailability()
}
const deletionUnavailable = computed(() => account.deletionAvailable.value === false)

const changeView = (nextView: string | number) => {
  if (account.busy.value || nextView === view.value || (nextView !== 'export' && nextView !== 'delete')) return
  resetDeletionFlow()
  view.value = nextView
  if (nextView === 'delete') loadSubscriptionSources()
}

watch(() => props.open, (open) => {
  if (open && view.value === 'delete') loadSubscriptionSources()
}, { immediate: true })

const showExport = () => changeView('export')

const restartDeletion = () => {
  if (!account.busy.value) resetDeletionFlow()
}

const handleBack = () => {
  if (account.busy.value) return
  if (view.value === 'delete' && deletionStage.value !== 'explain') restartDeletion()
  else if (view.value === 'delete') showExport()
  else requestClose()
}

const requestClose = () => {
  if (account.busy.value) return
  emit('close')
}

const afterLeave = () => {
  resetDeletionFlow()
  view.value = 'export'
  emit('after:leave')
}

const startDeletionVerification = async () => {
  if (account.busy.value || !subscriptionAcknowledged.value) return
  await account.startDeletionVerification()
}

const confirmBySignIn = async () => {
  if (account.busy.value || !subscriptionAcknowledged.value) return
  if (await account.confirmDeletionBySignIn()) confirmation.value = ''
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

const shouldPollExport = computed(() => props.open && view.value === 'export'
  && account.exportsUiEnabled.value
  && exportInProgress.value && !account.busy.value)
const exportPoller = useForegroundPolling({
  isActive: () => shouldPollExport.value,
  initialDelayMs: 5000,
  maxDelayMs: 30000,
  poll: async () => {
    await account.refresh({ dedupe: 'defer' })
    if (account.statusError.value) throw account.statusError.value
    const status = account.exportStatus.value
    return JSON.stringify([status?.id, status?.state, status?.phase, status?.progressBytes])
  }
})
watch(shouldPollExport, (active) => {
  if (active) exportPoller.start()
  else exportPoller.stop()
}, { immediate: true })

watch(
  () => [account.exportStatus.value?.id, account.exportStatus.value?.state] as const,
  ([id, state], [previousId, previousState]) => {
    if (view.value === 'export' && id && state !== 'failed' && (id !== previousId || state !== previousState)) {
      account.clearError()
    }
  }
)

</script>

<template>
  <DefineViewSwitch>
    <div class="flex justify-center" :inert="account.busy.value" :aria-disabled="account.busy.value || undefined">
      <MobileSegmentedControl
        v-if="useMobileShell"
        :model-value="view"
        :items="viewItems"
        aria-label="Account data view"
        class="max-w-xs"
        :style="view === 'delete' ? {
          '--mobile-segmented-selected-bg': 'color-mix(in srgb, var(--ui-error) 15%, var(--mobile-ledger-card))',
          '--mobile-segmented-selected-text': 'var(--ui-error)'
        } : undefined"
        block
        @update:model-value="changeView"
      />
      <div
        v-else
        class="flex min-h-11 w-fit max-w-full items-stretch gap-1 rounded-full border border-default/70 bg-default/90 p-1"
        role="radiogroup"
        aria-label="Account data view"
      >
        <button
          v-for="item in viewItems"
          :key="item.value"
          type="button"
          class="min-w-0 rounded-full px-3 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 motion-reduce:transition-none"
          :class="[
            item.value === 'delete' ? 'focus-visible:ring-error/30' : 'focus-visible:ring-primary/30',
            view === item.value
              ? item.value === 'delete'
                ? 'bg-error/15 text-error ring-1 ring-error/25 shadow-sm'
                : 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm'
              : 'bg-transparent text-muted hover:bg-muted/35 hover:text-default'
          ]"
          role="radio"
          :aria-checked="view === item.value"
          :disabled="account.busy.value"
          @click="changeView(item.value)"
        >{{ item.label }}</button>
      </div>
    </div>
  </DefineViewSwitch>

  <DefineDeletionActions>
    <div
      class="flex flex-wrap gap-2"
      :class="useMobileShell ? 'flex-col [&_button]:min-h-11 [&_button]:justify-center [&_button]:rounded-full' : deletionStage === 'explain' ? 'justify-end' : 'items-center'"
    >
      <template v-if="deletionStage === 'explain'">
        <AppButton
          tone="danger" icon="i-lucide-mail-check"
          :loading="account.operation.value === 'request-deletion-code'"
          :disabled="account.busy.value || !subscriptionAcknowledged || deletionUnavailable"
          @click="startDeletionVerification"
        >Send email code</AppButton>
        <UButton
          v-if="account.reauthProvider.value"
          color="neutral" variant="outline"
          :icon="account.reauthProvider.value === 'apple' ? 'i-simple-icons-apple' : 'i-simple-icons-google'"
          :loading="account.operation.value === 'reauth-deletion'"
          :disabled="account.busy.value || !subscriptionAcknowledged || deletionUnavailable"
          @click="confirmBySignIn"
        >Continue with {{ account.reauthProvider.value === 'apple' ? 'Apple' : 'Google' }}</UButton>
      </template>
      <template v-else-if="deletionStage === 'verify'">
        <AppButton
          tone="danger"
          :loading="account.operation.value === 'verify-deletion-code'"
          :disabled="account.busy.value || otp.trim().length < 6"
          @click="verifyCode"
        >Verify code</AppButton>
        <UButton color="neutral" variant="outline" :disabled="account.busy.value" :loading="account.operation.value === 'request-deletion-code'" @click="resendCode">Resend code</UButton>
      </template>
      <AppButton
        v-else
        tone="danger" icon="i-lucide-trash-2"
        :loading="account.operation.value === 'delete-account'"
        :disabled="account.busy.value || confirmation !== 'DELETE'"
        @click="account.permanentlyDelete(confirmation)"
      >Permanently delete account</AppButton>
    </div>
  </DefineDeletionActions>

  <DefineContent>
    <div
      class="mx-auto w-full"
      :class="useMobileShell
        ? 'max-w-2xl space-y-5 px-[var(--mobile-page-x)] py-5'
        : 'max-w-2xl space-y-6 px-5 py-5 sm:px-6 sm:py-6'"
    >
      <template v-if="view === 'export'">
        <section v-if="!account.exportsUiEnabled.value" class="flex items-start gap-3 rounded-card border border-default/60 bg-elevated/40 p-4 sm:p-5" aria-labelledby="account-export-coming-soon-title">
          <div class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
            <UIcon name="i-lucide-package-open" class="size-4.5" aria-hidden="true" />
          </div>
          <div class="min-w-0">
            <h3 id="account-export-coming-soon-title" class="text-base font-semibold text-highlighted">Export is coming soon</h3>
            <p class="mt-1 text-sm leading-relaxed text-muted">Download a private copy of your journal, habits, life story, and original media. We’re getting this ready for you.</p>
          </div>
        </section>
        <div v-else class="@container">
          <div class="grid grid-cols-1 gap-y-6 @lg:grid-cols-[minmax(0,1fr)_auto] @lg:gap-x-6">
            <section class="col-span-full grid grid-cols-subgrid items-center gap-y-4" aria-labelledby="account-export-title">
              <div class="flex items-start gap-3">
                <div class="grid size-9 shrink-0 place-items-center rounded-full bg-primary/10 text-primary">
                  <UIcon name="i-lucide-package-open" class="size-4.5" aria-hidden="true" />
                </div>
                <div class="min-w-0 flex-1">
                  <h3 id="account-export-title" class="text-base font-semibold text-highlighted">Export your data</h3>
                  <p class="mt-1 text-sm leading-relaxed text-muted">
                    Download one ZIP with portable JSON, a readable journal, and your original stored media.
                  </p>
                  <p class="mt-2 text-sm leading-relaxed text-muted">New exports can be requested once a day.</p>
                </div>
              </div>

              <div class="flex justify-end">
                <AppButton
                  icon="i-lucide-package-plus"
                  :loading="account.operation.value === 'request-export'"
                  :disabled="account.busy.value || exportInProgress || account.initialStatusPending.value || exportStatusUnavailable || Boolean(account.exportStatus.value?.retryable)"
                  @click="account.requestExport"
                >Create export</AppButton>
              </div>
            </section>

            <section
              v-if="account.initialStatusPending.value || exportStatusUnavailable || account.exportStatus.value"
              class="col-span-full grid grid-cols-subgrid items-center gap-y-4 border-t border-default/60 pt-5"
              aria-labelledby="account-export-status-title"
            >
              <div class="flex items-start gap-3" role="status" aria-live="polite" aria-atomic="true">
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
                <div class="min-w-0 flex-1">
                  <h3 id="account-export-status-title" class="text-base font-semibold leading-snug text-highlighted">
                    {{ exportStatusPresentation.title }}
                  </h3>
                  <p v-if="account.exportStatus.value?.state !== 'ready'" class="mt-1 text-sm leading-relaxed text-muted">{{ exportStatusPresentation.description }}</p>
                  <p v-if="account.exportStatus.value?.state !== 'ready' && exportStatusMetadata.length" class="mt-1.5 text-sm leading-relaxed text-muted">
                    {{ exportStatusMetadata.join(' · ') }}
                  </p>
                  <div v-if="readyExportMetadata.length" class="mt-2 flex max-w-full items-center gap-2.5 rounded-card border border-default/60 bg-elevated px-3 py-2 text-sm leading-relaxed text-muted">
                    <UIcon name="i-lucide-info" class="size-4 shrink-0 text-muted" aria-hidden="true" />
                    <div class="flex min-w-0 flex-col">
                      <span v-for="item in readyExportMetadata" :key="item" class="break-words">{{ item }}</span>
                    </div>
                  </div>
                </div>
              </div>
              <UProgress
                v-if="exportProgressPercent !== null"
                class="col-span-full order-last"
                :model-value="exportProgressPercent"
                size="xs"
                aria-label="Export preparation progress"
              />
              <div v-if="account.exportStatus.value?.state === 'ready' || account.exportStatus.value?.retryable || exportStatusUnavailable" class="flex justify-end">
                <AppButton
                  v-if="account.exportStatus.value?.state === 'ready'"
                  icon="i-lucide-download"
                  :disabled="account.busy.value"
                  @click="account.downloadExport"
                >{{ isNative ? 'Download on web' : 'Download ZIP' }}</AppButton>
                <AppButton
                  v-else-if="account.exportStatus.value?.retryable"
                  icon="i-lucide-refresh-cw"
                  :loading="account.operation.value === 'retry-export'"
                  :disabled="account.busy.value"
                  @click="account.retryExport"
                >Try again</AppButton>
                <UButton
                  v-else
                  color="neutral" variant="outline" icon="i-lucide-refresh-cw"
                  :disabled="account.busy.value || account.pending.value"
                  @click="account.refresh()"
                >Check again</UButton>
              </div>
            </section>

            <section v-if="account.availableExport.value" class="col-span-full grid grid-cols-subgrid items-center gap-y-4 border-t border-default/60 pt-5" aria-labelledby="account-previous-export-title">
              <div class="flex items-start gap-3">
                <div class="grid size-9 shrink-0 place-items-center rounded-full bg-muted text-muted">
                  <UIcon name="i-lucide-archive" class="size-4" aria-hidden="true" />
                </div>
                <div class="min-w-0 flex-1">
                  <h3 id="account-previous-export-title" class="text-base font-semibold text-highlighted">Previous export available</h3>
                  <p class="mt-1 text-sm leading-relaxed text-muted">
                    Your earlier copy is still available<span v-if="formatExportDate(account.availableExport.value.expiresAt)"> until {{ formatExportDate(account.availableExport.value.expiresAt) }}</span>.
                  </p>
                  <p v-if="account.availableExport.value.snapshotAt" class="mt-1.5 text-xs text-muted">
                    Data saved by {{ formatExportDate(account.availableExport.value.snapshotAt) }}
                  </p>
                </div>
              </div>
              <div class="flex justify-end">
                <UButton
                  color="neutral" variant="outline" icon="i-lucide-download"
                  :disabled="account.busy.value"
                  @click="account.downloadAvailableExport"
                >{{ isNative ? 'Previous export on web' : 'Download previous ZIP' }}</UButton>
              </div>
            </section>

            <UAlert v-if="account.error.value" class="col-span-full" color="error" variant="soft" :title="account.error.value" />
          </div>
        </div>
      </template>

      <template v-else>
        <section v-if="deletionStage === 'explain'" class="space-y-5" aria-labelledby="delete-explanation-title">
          <div class="flex items-start gap-3">
            <div class="grid size-9 shrink-0 place-items-center rounded-full bg-error/10 text-error">
              <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 id="delete-explanation-title" class="text-base font-semibold text-error">Delete your account</h3>
              <p class="mt-2 text-sm leading-relaxed text-muted">
                Your account and saved data will be permanently deleted.
              </p>
            </div>
          </div>

          <MobileRowGroup v-if="useMobileShell && account.exportsUiEnabled.value">
            <MobileListRow
              title="Export your data"
              :description="exportInProgress ? 'Download it when ready. Deletion cancels unfinished exports.'
                : exportAvailable ? 'Download your copy before deletion disables its links.' : 'Keep a copy before deleting.'"
              icon="i-lucide-download"
              icon-style="plain"
              :disabled="account.busy.value"
              @click="changeView('export')"
            />
          </MobileRowGroup>
          <div v-else class="flex items-start gap-3 text-sm leading-relaxed text-muted">
            <UIcon name="i-lucide-download" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p v-if="!account.exportsUiEnabled.value">Data export is not available yet.</p>
            <p v-else-if="exportInProgress">Wait for your export and download it first. Deletion cancels unfinished exports.</p>
            <p v-else-if="exportAvailable">Download your export first. Deletion disables its download links.</p>
            <p v-else>Export your data first if you want to keep a copy.</p>
          </div>

          <div v-if="!billing.status.value || activeSubscriptions.length || billing.error.value" class="space-y-2">
            <h4 :class="useMobileShell ? 'mobile-section-label' : 'text-base font-semibold text-highlighted'">Subscription</h4>
            <p v-if="billing.isLoading.value && !billing.status.value" class="text-sm text-muted">Checking subscriptions…</p>
            <p v-else-if="!billing.status.value" class="text-sm leading-relaxed text-muted">
              Couldn’t check subscriptions. Cancel any App Store or Google Play subscription separately.
            </p>
            <template v-else>
              <div v-if="webSubscription" class="space-y-2 p-3.5 text-sm leading-snug text-muted" :class="useMobileShell ? 'mobile-group' : 'rounded-card bg-elevated/60'">
                <p>
                  You have Pro{{ webSubscription.currentPeriodEndsAt ? ` until ${formatExportDate(webSubscription.currentPeriodEndsAt)}` : '' }}
                  ({{ webSubscription.cadence === 'annual' ? 'yearly' : 'monthly' }}, paid on the website).
                  <template v-if="renewalStopped || webSubscription.cancelAtPeriodEnd"> Renewal is stopped.</template>
                </p>
                <template v-if="!renewalStopped && !webSubscription.cancelAtPeriodEnd">
                  <p>Stop renewal to keep your account and data without future charges.</p>
                  <AppButton
                    v-if="billing.channel === 'web'" tone="secondary" size="sm"
                    :loading="stoppingRenewal" :disabled="account.busy.value" @click="stopRenewalInstead"
                  >Stop renewal instead</AppButton>
                  <p v-else>On the website, go to Settings → Plan.</p>
                </template>
                <p v-else-if="renewalStopped" class="text-highlighted">Your account and data are unchanged.</p>
              </div>
              <div v-for="subscription in storeSubscriptions" :key="subscription.source" class="space-y-2 p-3.5 text-sm leading-snug text-muted" :class="useMobileShell ? 'mobile-group' : 'rounded-card bg-elevated/60'">
                <p>
                  Deleting your account won’t stop {{ subscription.source === 'apple' ? 'App Store' : 'Google Play' }} charges. Cancel there first.
                </p>
                <UButton size="sm" color="neutral" variant="outline" :class="useMobileShell ? 'min-h-11 rounded-full' : undefined" @click="billing.manageSubscription(subscription.source)">
                  Manage in {{ storeLabel(subscription.source) }}
                </UButton>
              </div>
            </template>
            <p v-if="billing.error.value" class="text-sm leading-relaxed text-error">{{ billing.error.value }}</p>
          </div>

          <UCheckbox v-model="subscriptionAcknowledged" :label="acknowledgment" />
          <UAlert v-if="deletionUnavailable" color="warning" variant="soft" title="Deletion is temporarily unavailable." />
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
        </section>

        <section v-else-if="deletionStage === 'verify'" class="space-y-5" aria-labelledby="delete-verify-title">
          <div class="flex items-start gap-3">
            <div class="flex size-9 shrink-0 items-center justify-center rounded-full bg-error/10 text-error">
              <UIcon name="i-lucide-mail-check" class="size-4.5" aria-hidden="true" />
            </div>
            <div class="min-w-0">
              <h3 id="delete-verify-title" class="text-base font-semibold text-highlighted">Check your email</h3>
              <p class="mt-1 text-sm leading-relaxed text-muted">Enter the code sent to your account email.</p>
            </div>
          </div>
          <UFormField label="Verification code" class="max-w-sm">
            <UInput v-model="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" autofocus class="w-full" @keydown.enter.prevent="verifyCode" />
          </UFormField>
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
        </section>

        <section v-else class="space-y-5" aria-labelledby="delete-confirm-title">
          <div>
            <h3 id="delete-confirm-title" class="text-base font-semibold text-error">Permanently delete your account?</h3>
            <p class="mt-2 text-sm leading-relaxed text-muted">Your data cannot be recovered. Export links will stop working.</p>
          </div>
          <UFormField label="Type DELETE to confirm" class="max-w-sm">
            <UInput v-model="confirmation" autocomplete="off" class="w-full" @keydown.enter.prevent="account.permanentlyDelete(confirmation)" />
          </UFormField>
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
        </section>
        <DeletionActions v-if="!useMobileShell" />
      </template>
    </div>
  </DefineContent>

  <MobileFullscreenModal
    v-if="useMobileShell"
    :open="props.open"
    :title="title"
    header-tone="ledger"
    :dismissible="!account.busy.value"
    :footer-visible="view === 'delete'"
    :native-back="handleBack"
    @update:open="value => { if (!value) requestClose() }"
    @after:leave="afterLeave"
  >
    <template #header>
      <MobileFullscreenHeader :title="title" tone="ledger">
        <template #leading>
          <UButton
            v-if="view === 'delete' && deletionStage !== 'explain'"
            color="neutral" variant="ghost" square icon="i-lucide-arrow-left"
            class="mobile-icon-button" aria-label="Back to deletion overview"
            :disabled="account.busy.value" @click="restartDeletion"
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
    <template #content-header>
      <div class="px-[var(--mobile-page-x)] pt-4">
        <ViewSwitch />
      </div>
    </template>
    <Content />
    <template #footer>
      <DeletionActions />
    </template>
  </MobileFullscreenModal>

  <UModal
    v-else
    :open="props.open"
    :title="title"
    :close="false"
    :dismissible="!account.busy.value"
    :ui="{
      overlay: 'z-[130]',
      content: 'z-[131] w-[calc(100vw-2rem)] max-w-2xl max-h-[min(85dvh,52rem)] overflow-hidden',
      header: 'h-16 min-h-16 border-b border-default/70 bg-default/95 px-4 py-0 sm:px-5',
      body: 'min-h-0 overflow-y-auto overscroll-contain p-0'
    }"
    @update:open="value => { if (!value) requestClose() }"
    @after:leave="afterLeave"
  >
    <template #header>
      <div class="w-full">
        <div class="grid w-full grid-cols-[minmax(2.5rem,1fr)_minmax(0,auto)_minmax(2.5rem,1fr)] items-center gap-3">
          <div class="justify-self-start">
            <UButton
              v-if="view === 'delete' && deletionStage !== 'explain'"
              color="neutral" variant="ghost" icon="i-lucide-arrow-left" label="Back"
              aria-label="Back to deletion overview"
              :disabled="account.busy.value" @click="restartDeletion"
            />
          </div>
          <h2 class="text-balance text-center text-lg font-semibold text-highlighted sm:text-xl">{{ title }}</h2>
          <UButton
            color="error" variant="ghost" square icon="i-lucide-x"
            class="web-close-x justify-self-end" aria-label="Close account data"
            :disabled="account.busy.value" @click="requestClose"
          />
        </div>
      </div>
    </template>
    <template #body>
      <div class="-mt-2 px-5 sm:px-6"><ViewSwitch /></div>
      <Content />
    </template>
  </UModal>
</template>
