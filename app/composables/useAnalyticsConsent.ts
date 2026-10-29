export type AnalyticsConsentChoice = 'unknown' | 'allowed' | 'denied'

const ANONYMOUS_CONSENT_KEY = 'all-my-days:analytics-consent:v1'
const ACCOUNT_DENIAL_PREFIX = 'all-my-days:analytics-account-denied:v1:'
const PROMPT_DISMISSAL_PREFIX = 'all-my-days:analytics-prompt-dismissed:v1:'
const PENDING_DEFERRAL_PREFIX = 'all-my-days:analytics-prompt-pending:v1:'
const PENDING_CHOICE_PREFIX = 'all-my-days:analytics-choice-pending:v1:'

type StoredAnonymousChoice = { state: 'allowed' | 'denied'; decidedAt: string; consumed: boolean }
type PendingChoice = { userId: string; state: 'allowed' | 'denied'; expectedRevision: number; source: 'account' | 'anonymous' }
type ConsentResponse = { consent: { state: AnalyticsConsentChoice; revision: number; decidedAt: string | null; deferralCount?: number; source: 'account' | 'anonymous' | null } }

function control() {
  return (useNuxtApp() as any).$analyticsControl as {
    activate: (userId?: string | null) => Promise<unknown>
    suspend: (preserveIdentity?: boolean) => void
  } | undefined
}

function readAnonymousChoice(): StoredAnonymousChoice | null {
  try {
    const parsed = JSON.parse(localStorage.getItem(ANONYMOUS_CONSENT_KEY) || 'null')
    if (!parsed || !['allowed', 'denied'].includes(parsed.state) || typeof parsed.decidedAt !== 'string' || typeof parsed.consumed !== 'boolean') return null
    return parsed
  } catch {
    return null
  }
}

function writeAnonymousChoice(choice: StoredAnonymousChoice) {
  localStorage.setItem(ANONYMOUS_CONSENT_KEY, JSON.stringify(choice))
}

function accountDenialKey(userId: string) {
  return `${ACCOUNT_DENIAL_PREFIX}${userId}`
}

function hasLocalAccountDenial(userId: string) {
  if (!import.meta.client) return false
  try { return localStorage.getItem(accountDenialKey(userId)) === '1' } catch { return true }
}

function setLocalAccountDenial(userId: string, denied: boolean) {
  if (!import.meta.client) return
  try {
    if (denied) localStorage.setItem(accountDenialKey(userId), '1')
    else localStorage.removeItem(accountDenialKey(userId))
  } catch { /* in-memory state remains fail-closed when storage is unavailable */ }
}

export function useAnalyticsConsent() {
  const state = useState<AnalyticsConsentChoice>('analytics-consent.state', () => 'unknown')
  const revision = useState<number>('analytics-consent.revision', () => 0)
  const deferralCount = useState<number>('analytics-consent.deferral-count', () => 0)
  const accountReady = useState<boolean>('analytics-consent.account-ready', () => false)
  const promptDismissed = useState<boolean>('analytics-consent.prompt-dismissed', () => false)
  const pendingDeferral = useState<{ userId: string; count: number } | null>('analytics-consent.pending-deferral', () => null)
  const ownerId = useState<string | null>('analytics-consent.owner', () => null)
  const loading = useState<boolean>('analytics-consent.loading', () => false)
  const saving = useState<boolean>('analytics-consent.saving', () => false)
  const error = useState<string | null>('analytics-consent.error', () => null)
  const operationGeneration = useState<number>('analytics-consent.generation', () => 0)
  const anonymousConsumed = useState<boolean>('analytics-consent.anonymous-consumed', () => false)
  const pendingDenials = useState<string[]>('analytics-consent.pending-denials', () => [])
  const pendingChoice = useState<PendingChoice | null>('analytics-consent.pending-choice', () => null)
  const setPendingChoice = (userId: string, choice: PendingChoice | null) => {
    if (ownerId.value === userId) pendingChoice.value = choice
    if (!import.meta.client) return
    try {
      if (choice) localStorage.setItem(`${PENDING_CHOICE_PREFIX}${userId}`, JSON.stringify(choice))
      else localStorage.removeItem(`${PENDING_CHOICE_PREFIX}${userId}`)
    } catch { /* retain the current account's choice in memory */ }
  }
  const loadPendingChoice = (userId: string) => {
    if (pendingChoice.value?.userId === userId) return
    pendingChoice.value = null
    if (!import.meta.client) return
    try {
      const choice = JSON.parse(localStorage.getItem(`${PENDING_CHOICE_PREFIX}${userId}`) || 'null')
      if (choice?.userId === userId && ['allowed', 'denied'].includes(choice.state)
        && ['account', 'anonymous'].includes(choice.source) && Number.isSafeInteger(choice.expectedRevision)
        && choice.expectedRevision >= 0 && choice.expectedRevision <= 1_000_000) pendingChoice.value = choice
    } catch { /* optional storage; analytics stays fail-closed */ }
  }
  const isLocallyDenied = (userId: string) => pendingDenials.value.includes(userId) || hasLocalAccountDenial(userId)
  const rememberDenial = (userId: string, denied: boolean) => {
    pendingDenials.value = pendingDenials.value.filter(id => id !== userId)
    if (denied) pendingDenials.value.push(userId)
    setLocalAccountDenial(userId, denied)
  }
  const consumeAnonymousChoice = () => {
    anonymousConsumed.value = true
    const choice = readAnonymousChoice()
    if (choice) {
      try { writeAnonymousChoice({ ...choice, consumed: true }) } catch { /* in-memory fence remains */ }
    }
  }
  const config = useRuntimeConfig()
  const session = useSupabaseSession()
  const setPromptDismissed = (userId: string, dismissed: boolean) => {
    if (ownerId.value === userId) promptDismissed.value = dismissed
    if (!import.meta.client) return
    try {
      if (dismissed) sessionStorage.setItem(`${PROMPT_DISMISSAL_PREFIX}${userId}`, '1')
      else sessionStorage.removeItem(`${PROMPT_DISMISSAL_PREFIX}${userId}`)
    } catch { /* in-memory suppression still covers the current sign-in */ }
  }
  const setPendingDeferral = (userId: string, count: number | null) => {
    pendingDeferral.value = count === null ? null : { userId, count }
    try {
      if (count === null) sessionStorage.removeItem(`${PENDING_DEFERRAL_PREFIX}${userId}`)
      else sessionStorage.setItem(`${PENDING_DEFERRAL_PREFIX}${userId}`, String(count))
    } catch { /* preserve the in-memory uncertain-response fence */ }
  }

  const dismissPromptForSession = () => {
    if (ownerId.value) setPromptDismissed(ownerId.value, true)
  }

  const endpoint = () => isCapacitorNativeRuntime()
    ? `${nativeApiOrigin(config.public.mobileApiOrigin)}/api/analytics/consent`
    : '/api/analytics/consent'
  const sessionEndpoint = () => isCapacitorNativeRuntime()
    ? `${nativeApiOrigin(config.public.mobileApiOrigin)}/api/analytics/session`
    : '/api/analytics/session'
  const accountHeaders = (userId: string) => {
    const current = session.value as { access_token?: string; user?: { id?: string } } | null
    return current?.user?.id === userId && current.access_token
      ? { Authorization: `Bearer ${current.access_token}` }
      : null
  }
  const sendSessionHandshake = async (userId: string, headers: HeadersInit | null, acquisition?: Record<string, string>) => {
    if (!headers || ownerId.value !== userId || state.value !== 'allowed') return false
    const expected = operationGeneration.value
    const codes = acquisition ? {
      ...(acquisition.source ? { source: acquisition.source } : {}),
      ...(acquisition.medium ? { medium: acquisition.medium } : {}),
      ...(acquisition.campaign ? { campaign: acquisition.campaign } : {})
    } : undefined
    return await $fetch(sessionEndpoint(), { method: 'POST', headers, body: { mode: 'session', acquisition: codes } })
      .then(() => {
        if (expected === operationGeneration.value && ownerId.value === userId) useAnalyticsAcquisition().clear()
        return true
      }).catch(() => false)
  }

  const initializeAnonymous = async () => {
    if (!import.meta.client || ownerId.value || anonymousConsumed.value) return
    const choice = readAnonymousChoice()
    state.value = choice && !choice.consumed ? choice.state : 'unknown'
    revision.value = 0
    if (choice?.state === 'allowed' && !choice.consumed) await control()?.activate(null).catch(() => null)
    else control()?.suspend()
  }

  const refreshAccount = async (userId: string) => {
    if (saving.value && ownerId.value === userId) return false
    const expected = ++operationGeneration.value
    const headers = accountHeaders(userId)
    const locallyDenied = isLocallyDenied(userId)
    const previousOwner = ownerId.value
    const hasConfirmedAccount = previousOwner === userId && accountReady.value
    if (previousOwner && previousOwner !== userId) {
      setPromptDismissed(previousOwner, false)
      setPendingDeferral(previousOwner, null)
      consumeAnonymousChoice()
      useAnalyticsAcquisition().clear()
    }
    ownerId.value = userId
    loadPendingChoice(userId)
    if (pendingChoice.value?.state === 'denied') rememberDenial(userId, true)
    if (previousOwner !== userId) {
      promptDismissed.value = false
      try { promptDismissed.value = sessionStorage.getItem(`${PROMPT_DISMISSAL_PREFIX}${userId}`) === '1' } catch { /* storage is optional */ }
      pendingDeferral.value = null
      try {
        const count = Number(sessionStorage.getItem(`${PENDING_DEFERRAL_PREFIX}${userId}`))
        if (Number.isInteger(count) && count >= 1 && count <= 3) pendingDeferral.value = { userId, count }
      } catch { /* storage is optional */ }
    }
    if (!hasConfirmedAccount) {
      accountReady.value = false
      deferralCount.value = 0
      state.value = 'unknown'
    }
    saving.value = false
    loading.value = true
    error.value = null
    control()?.suspend(!previousOwner || previousOwner === userId)
    try {
      if (!headers) throw new Error('account_session_unavailable')
      const response = await $fetch<ConsentResponse>(endpoint(), { headers })
      if (expected !== operationGeneration.value || ownerId.value !== userId) return false
      revision.value = response.consent.revision
      deferralCount.value = response.consent.deferralCount ?? 0
      accountReady.value = true
      if (pendingDeferral.value?.userId === userId) {
        if (deferralCount.value >= pendingDeferral.value.count || response.consent.state !== 'unknown') {
          setPromptDismissed(userId, true)
        }
        setPendingDeferral(userId, null)
      }
      if (response.consent.state !== 'unknown') consumeAnonymousChoice()
      const queued = pendingChoice.value
      if (queued?.userId === userId) {
        setPromptDismissed(userId, true)
        if (response.consent.state === queued.state) {
          // Includes a successful write whose response was lost.
          setPendingChoice(userId, null)
          rememberDenial(userId, false)
        } else if (response.consent.revision === queued.expectedRevision) {
          loading.value = false
          return await setAccountConsent(queued.state, queued.source)
        } else if (queued.state === 'allowed') {
          setPendingChoice(userId, null)
          error.value = 'Your analytics preference changed elsewhere. Review it before enabling.'
        } else {
          // Never let a remote opt-in undo a local privacy choice. Rebase the
          // denial, but wait for the next sync opportunity rather than loop.
          setPendingChoice(userId, { ...queued, expectedRevision: response.consent.revision })
        }
      }
      if (response.consent.state === 'denied') {
        rememberDenial(userId, false)
        state.value = 'denied'
      } else if (isLocallyDenied(userId)) {
        state.value = 'denied'
      } else {
        state.value = response.consent.state
      }
      if (state.value === 'allowed') {
        if (!previousOwner && response.consent.source !== 'anonymous') control()?.suspend()
        await control()?.activate(userId)
        if (expected === operationGeneration.value && ownerId.value === userId) {
          const acquisition = response.consent.source === 'anonymous'
            ? useAnalyticsAcquisition().read() ?? undefined
            : undefined
          await sendSessionHandshake(userId, headers, acquisition)
        }
      }
      return true
    } catch {
      if (expected === operationGeneration.value) {
        if (!hasConfirmedAccount || state.value === 'allowed') {
          state.value = isLocallyDenied(userId) ? 'denied' : 'unknown'
          accountReady.value = false
        }
        control()?.suspend(true)
        error.value = locallyDenied || pendingChoice.value?.userId === userId
          ? null
          : 'Analytics preference could not be refreshed. It remains off.'
      }
      return false
    } finally {
      if (expected === operationGeneration.value) loading.value = false
    }
  }

  const setAccountConsent = async (next: 'allowed' | 'denied', source: 'account' | 'anonymous' = 'account') => {
    const userId = ownerId.value
    if (!userId || loading.value || saving.value) return false
    const expected = ++operationGeneration.value
    const headers = accountHeaders(userId)
    saving.value = true
    error.value = null
    setPendingChoice(userId, { userId, state: next, expectedRevision: revision.value, source })
    setPromptDismissed(userId, true)
    if (next === 'denied') {
      rememberDenial(userId, true)
      state.value = 'denied'
      control()?.suspend()
    } else {
      state.value = 'unknown'
      control()?.suspend(true)
    }
    try {
      if (!headers) throw new Error('account_session_unavailable')
      const response = await $fetch<ConsentResponse>(endpoint(), {
        method: 'PUT', headers,
        body: { state: next, expectedRevision: revision.value, source }
      })
      if (expected !== operationGeneration.value || ownerId.value !== userId) return false
      state.value = response.consent.state
      revision.value = response.consent.revision
      deferralCount.value = response.consent.deferralCount ?? 0
      setPendingChoice(userId, null)
      consumeAnonymousChoice()
      if (next === 'allowed') {
        rememberDenial(userId, false)
        await control()?.activate(userId)
        if (source === 'account' && expected === operationGeneration.value && ownerId.value === userId) {
          await sendSessionHandshake(userId, headers)
        }
      } else {
        rememberDenial(userId, false)
      }
      return true
    } catch (failure: any) {
      if (expected === operationGeneration.value) {
        const current = failure?.data?.data?.consent ?? failure?.data?.consent
        if (Number.isSafeInteger(current?.revision) && current.revision >= revision.value) revision.value = current.revision
        control()?.suspend()
        if (next === 'allowed') state.value = isLocallyDenied(userId) ? 'denied' : 'unknown'
        const status = Number(failure?.statusCode ?? failure?.status ?? failure?.response?.status ?? 0)
        if (status === 409 && current?.state === next) {
          // Reconcile on the next foreground read before activating analytics.
          error.value = null
        } else if (status === 409 && next === 'allowed') {
          setPendingChoice(userId, null)
          error.value = 'Your analytics preference changed elsewhere. Review it before enabling.'
        } else if (status >= 400 && status < 500 && ![401, 408, 409, 429].includes(status)) {
          setPendingChoice(userId, null)
          error.value = 'Your analytics preference could not be saved. Please try again.'
        } else {
          error.value = null
        }
      }
      return false
    } finally {
      if (expected === operationGeneration.value) saving.value = false
    }
  }

  const deferAccountConsent = async () => {
    const userId = ownerId.value
    if (!userId || !accountReady.value || state.value !== 'unknown' || loading.value || saving.value) return false
    const expected = ++operationGeneration.value
    const targetCount = deferralCount.value + 1
    const expectedRevision = revision.value
    saving.value = true
    error.value = null
    control()?.suspend()
    setPendingDeferral(userId, targetCount)
    // Optimistic: the prompt hides at once and comes back only if the deferral is confirmed lost.
    setPromptDismissed(userId, true)
    try {
      const headers = accountHeaders(userId)
      if (!headers) throw new Error('account_session_unavailable')
      const response = await $fetch<ConsentResponse>(endpoint(), {
        method: 'PUT', headers, body: { state: 'deferred', expectedRevision, source: 'account' }
      })
      if (expected !== operationGeneration.value || ownerId.value !== userId) return false
      state.value = response.consent.state
      revision.value = response.consent.revision
      deferralCount.value = response.consent.deferralCount ?? 0
      consumeAnonymousChoice()
      setPendingDeferral(userId, null)
      return true
    } catch {
      if (expected !== operationGeneration.value || ownerId.value !== userId) return false
      // Reconcile an uncertain response before allowing another increment.
      saving.value = false
      const refreshed = await refreshAccount(userId)
      if (ownerId.value !== userId || !refreshed) return false
      if (deferralCount.value >= targetCount || state.value !== 'unknown') return true
      setPromptDismissed(userId, false)
      error.value = 'Your choice could not be saved. Please try again when you are online.'
      return false
    } finally {
      if (expected === operationGeneration.value) saving.value = false
    }
  }

  const setAnonymousConsent = async (next: 'allowed' | 'denied') => {
    if (!import.meta.client || ownerId.value) return false
    state.value = next
    anonymousConsumed.value = false
    if (next === 'denied') control()?.suspend()
    try {
      writeAnonymousChoice({ state: next, decidedAt: new Date().toISOString(), consumed: false })
    } catch {
      if (next === 'allowed') {
        state.value = 'unknown'
        control()?.suspend()
      }
      return false
    }
    if (next === 'allowed') await control()?.activate(null).catch(() => null)
    return true
  }

  const pauseForSessionResolution = () => {
    operationGeneration.value += 1
    state.value = 'unknown'
    loading.value = true
    accountReady.value = false
    saving.value = false
    error.value = null
    control()?.suspend(true)
  }

  const adoptAnonymousChoiceForSignup = async () => {
    if (!ownerId.value || state.value !== 'unknown' || revision.value !== 0 || loading.value || anonymousConsumed.value || pendingChoice.value) return false
    const userId = ownerId.value
    const choice = readAnonymousChoice()
    if (!choice || choice.consumed) return false
    const saved = await setAccountConsent(choice.state, 'anonymous')
    if (saved && ownerId.value === userId) {
      anonymousConsumed.value = true
      try { writeAnonymousChoice({ ...choice, consumed: true }) } catch { /* server consent remains authoritative */ }
      if (choice.state === 'allowed' && ownerId.value) {
        const acquisition = useAnalyticsAcquisition().read() ?? undefined
        await sendSessionHandshake(ownerId.value, accountHeaders(ownerId.value), acquisition)
      }
    }
    return saved
  }

  const clearIdentity = async () => {
    const hadAccount = Boolean(ownerId.value)
    if (!hadAccount) {
      loading.value = false
      await initializeAnonymous()
      return
    }
    operationGeneration.value += 1
    setPromptDismissed(ownerId.value!, false)
    setPendingDeferral(ownerId.value!, null)
    consumeAnonymousChoice()
    ownerId.value = null
    pendingChoice.value = null
    state.value = 'unknown'
    revision.value = 0
    deferralCount.value = 0
    accountReady.value = false
    promptDismissed.value = false
    error.value = null
    loading.value = false
    saving.value = false
    control()?.suspend()
    useAnalyticsAcquisition().clear()
    await initializeAnonymous()
  }

  return {
    state: readonly(state), revision: readonly(revision), ownerId: readonly(ownerId),
    loading: readonly(loading), saving: readonly(saving), error: readonly(error),
    deferralCount: readonly(deferralCount), accountReady: readonly(accountReady), promptDismissed: readonly(promptDismissed),
    enabled: computed(() => state.value === 'allowed'),
    pendingChoice: computed(() => pendingChoice.value?.userId === ownerId.value ? pendingChoice.value?.state ?? null : null),
    denialPending: computed(() => Boolean(ownerId.value && state.value === 'denied' && isLocallyDenied(ownerId.value))),
    initializeAnonymous, refreshAccount, setAccountConsent, deferAccountConsent, setAnonymousConsent,
    adoptAnonymousChoiceForSignup, clearIdentity, pauseForSessionResolution, dismissPromptForSession
  }
}
