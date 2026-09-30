<script setup lang="ts">
import { createReusableTemplate } from '@vueuse/core'
import type { AccountDataView } from '~/composables/useAccountDataModal'

const props = withDefaults(defineProps<{ open: boolean; initialView?: AccountDataView }>(), {
  initialView: 'export'
})
const emit = defineEmits<{ close: []; 'after:leave': [] }>()
const account = useAccountData()
const billing = useBilling()
const { isDemoMode } = useDemoMode()
const { isNative, useMobileShell } = useMobileShellRuntime()
const [DefineContent, Content] = createReusableTemplate()
const [DefineViewSwitch, ViewSwitch] = createReusableTemplate()

const view = ref<AccountDataView>(props.initialView)
const viewItems = [
  { label: 'Export', value: 'export' },
  { label: 'Delete', value: 'delete' }
] as const
const otp = ref('')
const confirmation = ref('')
const subscriptionAcknowledged = ref(false)
let pollTimer: ReturnType<typeof setTimeout> | null = null
let pollDelayMs = 5000
let appStateListener: { remove: () => Promise<void> } | null = null
let disposed = false

const title = 'Your data and account'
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
}

const loadSubscriptionSources = () => {
  if (!isDemoMode.value && !billing.status.value) void billing.fetchStatus().catch(() => undefined)
}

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
  if (isDemoMode.value || account.busy.value || !subscriptionAcknowledged.value) return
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
  if (disposed || !props.open || !account.exportsUiEnabled.value || !exportInProgress.value || !import.meta.client) return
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
    if (account.exportsUiEnabled.value && props.open && !account.busy.value) void account.refresh()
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
    if (view.value === 'export' && id && state !== 'failed' && (id !== previousId || state !== previousState)) {
      account.clearError()
    }
  }
)

onMounted(async () => {
  if (!account.exportsUiEnabled.value) return
  document.addEventListener('visibilitychange', handleVisibilityChange)
  if (isNative.value) {
    const { App } = await import('@capacitor/app')
    if (disposed) return
    const listener = await App.addListener('appStateChange', ({ isActive }) => {
      if (!disposed && account.exportsUiEnabled.value && isActive && props.open && !account.busy.value) void account.refresh()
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

  <DefineContent>
    <div
      class="mx-auto w-full"
      :class="useMobileShell
        ? 'max-w-2xl space-y-5 px-[var(--mobile-page-x)] py-5'
        : 'max-w-2xl space-y-6 px-5 py-5 sm:px-6 sm:py-6'"
    >
      <template v-if="view === 'export'">
        <section v-if="!account.exportsUiEnabled.value" class="flex items-start gap-3 rounded-lg border border-default/60 bg-elevated/40 p-4 sm:p-5" aria-labelledby="account-export-coming-soon-title">
          <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
            <UIcon name="i-lucide-package-open" class="size-4.5" aria-hidden="true" />
          </div>
          <div class="min-w-0">
            <h3 id="account-export-coming-soon-title" class="font-display text-base font-semibold text-highlighted">Export is coming soon</h3>
            <p class="mt-1 text-sm leading-relaxed text-muted">Download a private copy of your journal, habits, life story, and original media. We’re getting this ready for you.</p>
          </div>
        </section>
        <div v-else class="@container">
          <div class="grid grid-cols-1 gap-y-6 @lg:grid-cols-[minmax(0,1fr)_auto] @lg:gap-x-6">
            <section class="col-span-full grid grid-cols-subgrid items-center gap-y-4" aria-labelledby="account-export-title">
              <div class="flex items-start gap-3">
                <div class="grid size-9 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
                  <UIcon name="i-lucide-package-open" class="size-4.5" aria-hidden="true" />
                </div>
                <div class="min-w-0 flex-1">
                  <h3 id="account-export-title" class="font-display text-base font-semibold text-highlighted">Export your data</h3>
                  <p class="mt-1 text-sm leading-relaxed text-muted">
                    Download one ZIP with portable JSON, a readable journal, and your original stored media.
                  </p>
                  <p class="mt-2 text-sm leading-relaxed text-muted">New exports can be requested once a day.</p>
                </div>
              </div>

              <div class="flex justify-end">
                <UButton
                  color="primary" icon="i-lucide-package-plus"
                  :loading="account.operation.value === 'request-export'"
                  :disabled="isDemoMode || account.busy.value || exportInProgress || account.initialStatusPending.value || exportStatusUnavailable || Boolean(account.exportStatus.value?.retryable)"
                  @click="account.requestExport"
                >Create export</UButton>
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
                  <h3 id="account-export-status-title" class="font-display text-base font-semibold leading-snug text-highlighted">
                    {{ exportStatusPresentation.title }}
                  </h3>
                  <p v-if="account.exportStatus.value?.state !== 'ready'" class="mt-1 text-sm leading-relaxed text-muted">{{ exportStatusPresentation.description }}</p>
                  <p v-if="account.exportStatus.value?.state !== 'ready' && exportStatusMetadata.length" class="mt-1.5 text-sm leading-relaxed text-muted">
                    {{ exportStatusMetadata.join(' · ') }}
                  </p>
                  <div v-if="readyExportMetadata.length" class="mt-2 flex max-w-full items-center gap-2.5 rounded-lg border border-default/70 bg-elevated px-3 py-2 text-sm leading-relaxed text-muted">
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
                  :disabled="isDemoMode || account.busy.value"
                  @click="account.retryExport"
                >Try again</UButton>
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
                <div class="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-muted">
                  <UIcon name="i-lucide-archive" class="size-4" aria-hidden="true" />
                </div>
                <div class="min-w-0 flex-1">
                  <h3 id="account-previous-export-title" class="font-display text-base font-semibold text-highlighted">Previous export available</h3>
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
            <div class="grid size-8 shrink-0 place-items-center rounded-full bg-error/10 text-error">
              <UIcon name="i-lucide-trash-2" class="size-4" aria-hidden="true" />
            </div>
            <div class="min-w-0 flex-1">
              <h3 id="delete-explanation-title" class="font-display text-base font-semibold text-error">Delete your account</h3>
              <p class="mt-2 text-sm leading-relaxed text-muted">
                Permanently deletes your account and all saved data. This cannot be undone.
              </p>
            </div>
          </div>

          <div class="flex items-start gap-3 rounded-lg bg-elevated/60 p-3.5 text-sm leading-relaxed text-muted">
            <UIcon name="i-lucide-download" class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            <p v-if="!account.exportsUiEnabled.value">Export is not available yet. Only delete your account if you no longer need your saved data.</p>
            <p v-else-if="exportInProgress">Wait for your export and download it first. Deletion cancels unfinished exports.</p>
            <p v-else-if="exportAvailable">Download your export first. Deletion disables its download links.</p>
            <p v-else>Export your data first if you want to keep a copy.</p>
          </div>

          <div class="space-y-3 border-y border-default/60 py-4">
            <div>
              <h4 class="font-display text-base font-semibold text-highlighted">Subscriptions</h4>
              <p class="mt-1 text-sm leading-relaxed text-muted">
                Account deletion does not cancel subscriptions or issue refunds.
              </p>
            </div>
            <p v-if="billing.isLoading.value && !billing.status.value" class="text-sm text-muted">Checking subscriptions…</p>
            <template v-else-if="subscriptionSources.length">
              <div class="flex flex-wrap gap-2">
                <UButton
                  v-for="source in subscriptionSources" :key="source" size="sm"
                  color="neutral" variant="outline" @click="billing.manageSubscription(source)"
                >Manage {{ subscriptionLabel(source) }}</UButton>
              </div>
            </template>
            <p v-else-if="!billing.status.value" class="text-sm leading-relaxed text-muted">
              Subscription status unavailable. Check your store or payment provider.
            </p>
            <p v-if="billing.error.value" class="text-sm leading-relaxed text-error">{{ billing.error.value }}</p>
            <UCheckbox
              v-model="subscriptionAcknowledged"
              label="I understand deletion does not cancel subscriptions or refund payments."
            />
          </div>

          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />

          <div class="flex justify-end">
            <UButton
              color="error" icon="i-lucide-mail-check"
              :loading="account.operation.value === 'request-deletion-code'"
              :disabled="isDemoMode || account.busy.value || !subscriptionAcknowledged"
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
              <h3 id="delete-verify-title" class="font-display text-base font-semibold text-highlighted">Check your email</h3>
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
              :disabled="account.busy.value || otp.trim().length < 6"
              @click="verifyCode"
            >Verify code</UButton>
            <UButton color="neutral" variant="outline" :disabled="account.busy.value" :loading="account.operation.value === 'request-deletion-code'" @click="resendCode">Send a new code</UButton>
          </div>
        </section>

        <section v-else class="space-y-5" aria-labelledby="delete-confirm-title">
          <div>
            <h3 id="delete-confirm-title" class="font-display text-base font-semibold text-error">Permanently delete your account?</h3>
            <p class="mt-2 text-sm leading-relaxed text-muted">Type DELETE to confirm. Your data cannot be recovered and export links will stop working.</p>
          </div>
          <UFormField label="Type DELETE to confirm" class="max-w-sm">
            <UInput v-model="confirmation" autocomplete="off" class="w-full" @keydown.enter.prevent="account.permanentlyDelete(confirmation)" />
          </UFormField>
          <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
          <UButton
            color="error" icon="i-lucide-trash-2"
            :loading="account.operation.value === 'delete-account'"
            :disabled="account.busy.value || confirmation !== 'DELETE'"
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
      header: 'border-b border-default/60 px-5 py-4 sm:px-6',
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
          <h2 class="text-balance text-center font-display text-lg font-semibold text-highlighted">{{ title }}</h2>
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
