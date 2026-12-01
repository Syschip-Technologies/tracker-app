<!--
  Invariants:
  Launch: Settings Export/Delete actions open the matching view via useAccountDataModal.launch(); the layout remounts this modal per request, so `view` reads initialView once.
  Stable title with an Export / Delete segmented switch below the header boundary; Delete uses the shared error color. Switching away from Delete clears verification; the switch is locked while a request runs.
  Both views are Settings-style rows (AccountDataRow inside MobileRowGroup on mobile, the label/control grid on web): one short line per row, no icon tiles or per-stage headings. Export: what it contains, the latest export's status with its action, a previous export. Delete: "Before you delete" (export, subscriptions), then the one active step (acknowledge, email code, or type DELETE); its buttons sit in the mobile footer and right-aligned on web.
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
const [DefineGroup, Group] = createReusableTemplate<{ label: string }>()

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
  if (account.initialStatusPending.value) return { title: 'Checking export status', icon: 'i-lucide-circle-dashed', tone: 'primary', busy: true }
  if (exportStatusUnavailable.value) return {
    title: 'Status unavailable', description: 'Check your connection and try again.', icon: 'i-lucide-cloud-off', tone: 'warning'
  }
  const status = account.exportStatus.value
  if (!status) return { title: 'No export yet', icon: 'i-lucide-archive', tone: 'neutral' }
  const later = 'You can close this and check back later.'
  if (status.state === 'queued') return { title: 'Preparing your export', description: later, icon: 'i-lucide-circle-dashed', tone: 'primary', busy: true }
  if (status.state === 'preparing') return {
    title: status.phase === 'snapshot' ? 'Collecting your data' : status.phase === 'archive' ? 'Packaging your export' : 'Finishing your export',
    description: later, icon: 'i-lucide-circle-dashed', tone: 'primary', busy: true
  }
  if (status.state === 'ready') return { title: 'Ready to download', icon: 'i-lucide-circle-check', tone: 'success' }
  if (status.state === 'failed') return {
    title: 'Export failed',
    description: status.errorCode === 'account_changed'
      ? 'Your data changed while it was being prepared. Try again after you finish editing.'
      : 'Your data is unchanged; it is safe to try again.',
    icon: 'i-lucide-circle-alert', tone: 'error'
  }
  return { title: 'Export expired', description: 'Create a new one to download.', icon: 'i-lucide-clock-3', tone: 'warning' }
})
const toneClass: Record<ExportStatusTone, string> = {
  neutral: 'text-muted', primary: 'text-primary', success: 'text-success', warning: 'text-warning', error: 'text-error'
}

// One line under the status: size, when the data was saved and, once ready, until when it can be downloaded.
const exportStatusDetail = computed(() => {
  const status = account.exportStatus.value
  const parts: string[] = []
  if (status?.archiveBytes) parts.push(formatBytes(status.archiveBytes))
  const snapshot = formatExportDate(status?.snapshotAt)
  if (snapshot && status?.state !== 'queued') parts.push(`saved ${snapshot}`)
  const expiry = status?.state === 'ready' ? formatExportDate(status.expiresAt) : ''
  if (expiry) parts.push(`available until ${expiry}`)
  const meta = parts.join(' · ')
  const description = exportStatusPresentation.value.description
  return [description, meta ? meta.charAt(0).toUpperCase() + meta.slice(1) : ''].filter(Boolean).join(' ') || undefined
})
const previousExportDetail = computed(() => {
  const previous = account.availableExport.value
  if (!previous) return undefined
  const saved = formatExportDate(previous.snapshotAt)
  const until = formatExportDate(previous.expiresAt)
  return [saved ? `Saved ${saved}` : '', until ? `available until ${until}` : ''].filter(Boolean).join(' · ') || undefined
})

// Delete overview, one short line per row.
const deleteExportDetail = computed(() => !account.exportsUiEnabled.value ? 'Export isn’t available yet.'
  : exportInProgress.value ? 'Your export is still being prepared. Deleting cancels it.'
    : exportAvailable.value ? 'Download your export first. Deleting disables its links.'
      : 'Deleting is permanent. Keep a copy first.')
const webSubscriptionDetail = computed(() => {
  const subscription = webSubscription.value
  if (!subscription) return undefined
  const until = subscription.currentPeriodEndsAt ? ` until ${formatExportDate(subscription.currentPeriodEndsAt)}` : ''
  const plan = `Pro${until} (${subscription.cadence === 'annual' ? 'yearly' : 'monthly'}, website).`
  if (renewalStopped.value) return `${plan} Renewal stopped; your account and data are unchanged.`
  if (subscription.cancelAtPeriodEnd) return `${plan} Renewal is stopped. Deleting ends Pro now, with no automatic refund.`
  return billing.channel === 'web'
    ? `${plan} Deleting ends Pro now, with no automatic refund. To stop paying but keep your data, stop renewal instead.`
    : `${plan} Deleting ends Pro now, with no automatic refund. To stop paying but keep your data, stop renewal in Settings → Plan on the website.`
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
      :class="useMobileShell ? 'flex-col [&_button]:min-h-11 [&_button]:justify-center [&_button]:rounded-full' : 'items-center justify-end'"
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

  <DefineGroup v-slot="{ label, $slots }">
    <MobileRowGroup v-if="useMobileShell" :label="label"><component :is="$slots.default" /></MobileRowGroup>
    <div v-else class="border-b border-default/40 last:border-b-0"><component :is="$slots.default" /></div>
  </DefineGroup>

  <DefineContent>
    <div
      class="mx-auto w-full max-w-2xl"
      :class="useMobileShell ? 'space-y-5 px-[var(--mobile-page-x)] py-5' : 'space-y-4 px-5 pb-5 sm:px-6'"
    >
      <template v-if="view === 'export'">
        <Group label="Export">
          <AccountDataRow
            label="Export"
            title="A copy of your data"
            :detail="account.exportsUiEnabled.value
              ? 'One ZIP with your journal, habits, story and original media. One new export a day.'
              : 'Coming soon: a private copy of your journal, habits, story and original media.'"
          >
            <AppButton
              v-if="account.exportsUiEnabled.value"
              size="sm" icon="i-lucide-package-plus"
              :loading="account.operation.value === 'request-export'"
              :disabled="account.busy.value || exportInProgress || account.initialStatusPending.value || exportStatusUnavailable || Boolean(account.exportStatus.value?.retryable)"
              @click="account.requestExport"
            >Create export</AppButton>
          </AccountDataRow>

          <AccountDataRow
            v-if="account.exportsUiEnabled.value && (account.initialStatusPending.value || exportStatusUnavailable || account.exportStatus.value)"
            label="Latest export"
            live
            :title="exportStatusPresentation.title"
            :detail="exportStatusDetail"
            :icon="exportStatusPresentation.icon"
            :icon-class="toneClass[exportStatusPresentation.tone]"
            :spin="exportStatusPresentation.busy"
          >
            <AppButton
              v-if="account.exportStatus.value?.state === 'ready'"
              size="sm" icon="i-lucide-download"
              :disabled="account.busy.value"
              @click="account.downloadExport"
            >{{ isNative ? 'Download on web' : 'Download ZIP' }}</AppButton>
            <AppButton
              v-else-if="account.exportStatus.value?.retryable"
              size="sm" icon="i-lucide-refresh-cw"
              :loading="account.operation.value === 'retry-export'"
              :disabled="account.busy.value"
              @click="account.retryExport"
            >Try again</AppButton>
            <UButton
              v-else-if="exportStatusUnavailable"
              size="sm" color="neutral" variant="outline" icon="i-lucide-refresh-cw"
              :disabled="account.busy.value || account.pending.value"
              @click="account.refresh()"
            >Check again</UButton>
            <template v-if="exportProgressPercent !== null" #body>
              <UProgress :model-value="exportProgressPercent" size="xs" aria-label="Export preparation progress" />
            </template>
          </AccountDataRow>

          <AccountDataRow
            v-if="account.exportsUiEnabled.value && account.availableExport.value"
            label="Previous export"
            title="Previous export"
            :detail="previousExportDetail"
          >
            <UButton
              size="sm" color="neutral" variant="outline" icon="i-lucide-download"
              :disabled="account.busy.value"
              @click="account.downloadAvailableExport"
            >{{ isNative ? 'Download on web' : 'Download' }}</UButton>
          </AccountDataRow>
        </Group>
        <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
      </template>

      <template v-else>
        <template v-if="deletionStage === 'explain'">
          <Group label="Before you delete">
            <AccountDataRow label="Your data" title="Export a copy" :detail="deleteExportDetail">
              <UButton
                v-if="account.exportsUiEnabled.value"
                size="sm" color="neutral" variant="outline" icon="i-lucide-download"
                :disabled="account.busy.value" @click="changeView('export')"
              >Export</UButton>
            </AccountDataRow>

            <template v-if="!billing.status.value || activeSubscriptions.length || billing.error.value">
              <AccountDataRow
                v-if="!billing.status.value"
                label="Subscription"
                title="Subscription"
                :detail="billing.isLoading.value ? 'Checking subscriptions…' : 'Couldn’t check. Cancel any App Store or Google Play subscription yourself.'"
              />
              <AccountDataRow v-if="webSubscription" label="Subscription" title="Website subscription" :detail="webSubscriptionDetail">
                <AppButton
                  v-if="billing.channel === 'web' && !renewalStopped && !webSubscription.cancelAtPeriodEnd"
                  tone="secondary" size="sm"
                  :loading="stoppingRenewal" :disabled="account.busy.value" @click="stopRenewalInstead"
                >Stop renewal instead</AppButton>
              </AccountDataRow>
              <AccountDataRow
                v-for="subscription in storeSubscriptions" :key="subscription.source"
                label="Subscription"
                :title="subscription.source === 'apple' ? 'App Store subscription' : 'Google Play subscription'"
                :detail="`Deleting won’t stop ${storeLabel(subscription.source)} charges. Cancel there first.`"
              >
                <UButton size="sm" color="neutral" variant="outline" :aria-label="`Manage in ${storeLabel(subscription.source)}`" @click="billing.manageSubscription(subscription.source)">Manage</UButton>
              </AccountDataRow>
              <p v-if="billing.error.value" class="px-3.5 py-2 text-xs text-error sm:px-0">{{ billing.error.value }}</p>
            </template>
          </Group>

          <Group label="Delete account">
            <AccountDataRow label="Delete" title="Delete your account" detail="Your account and everything in it are permanently deleted.">
              <template #body>
                <UCheckbox v-model="subscriptionAcknowledged" :label="acknowledgment" />
              </template>
            </AccountDataRow>
          </Group>
        </template>

        <Group v-else-if="deletionStage === 'verify'" label="Verify it’s you">
          <AccountDataRow label="Email code" title="Check your email" detail="Enter the code sent to your account email.">
            <template #body>
              <UInput
                v-model="otp" inputmode="numeric" autocomplete="one-time-code" maxlength="10" autofocus
                placeholder="Verification code" aria-label="Verification code" class="w-full max-w-sm"
                @keydown.enter.prevent="verifyCode"
              />
            </template>
          </AccountDataRow>
        </Group>

        <Group v-else label="Confirm deletion">
          <AccountDataRow label="Confirm" title="Permanently delete your account?" detail="This can’t be undone. Export links stop working.">
            <template #body>
              <UInput
                v-model="confirmation" autocomplete="off" placeholder="Type DELETE" aria-label="Type DELETE to confirm"
                class="w-full max-w-sm" @keydown.enter.prevent="account.permanentlyDelete(confirmation)"
              />
            </template>
          </AccountDataRow>
        </Group>

        <UAlert v-if="deletionStage === 'explain' && deletionUnavailable" color="warning" variant="soft" title="Deletion is temporarily unavailable." />
        <UAlert v-if="account.error.value" color="error" variant="soft" :title="account.error.value" />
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
      <div class="px-5 pt-4 sm:px-6"><ViewSwitch /></div>
      <Content />
    </template>
  </UModal>
</template>
