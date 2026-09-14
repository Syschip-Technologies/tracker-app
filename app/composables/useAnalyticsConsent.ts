export type AnalyticsConsentChoice = 'unknown' | 'allowed' | 'denied'

const ANONYMOUS_CONSENT_KEY = 'all-my-days:analytics-consent:v1'
const ACCOUNT_DENIAL_PREFIX = 'all-my-days:analytics-account-denied:v1:'

type StoredAnonymousChoice = { state: 'allowed' | 'denied'; decidedAt: string; consumed: boolean }
type ConsentResponse = { consent: { state: AnalyticsConsentChoice; revision: number; decidedAt: string | null; source: 'account' | 'anonymous' | null } }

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
  const ownerId = useState<string | null>('analytics-consent.owner', () => null)
  const loading = useState<boolean>('analytics-consent.loading', () => false)
  const saving = useState<boolean>('analytics-consent.saving', () => false)
  const error = useState<string | null>('analytics-consent.error', () => null)
  const operationGeneration = useState<number>('analytics-consent.generation', () => 0)
  const anonymousConsumed = useState<boolean>('analytics-consent.anonymous-consumed', () => false)
  const pendingDenials = useState<string[]>('analytics-consent.pending-denials', () => [])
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

  const endpoint = () => isCapacitorNativeRuntime()
    ? `${String(config.public.mobileApiOrigin || '').replace(/\/+$/, '')}/api/analytics/consent`
    : '/api/analytics/consent'
  const sessionEndpoint = () => isCapacitorNativeRuntime()
    ? `${String(config.public.mobileApiOrigin || '').replace(/\/+$/, '')}/api/analytics/session`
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
    if (previousOwner && previousOwner !== userId) {
      consumeAnonymousChoice()
      useAnalyticsAcquisition().clear()
    }
    ownerId.value = userId
    saving.value = false
    state.value = 'unknown'
    loading.value = true
    error.value = null
    control()?.suspend(!previousOwner || previousOwner === userId)
    try {
      if (!headers) throw new Error('account_session_unavailable')
      const response = await $fetch<ConsentResponse>(endpoint(), { headers })
      if (expected !== operationGeneration.value || ownerId.value !== userId) return false
      revision.value = response.consent.revision
      if (response.consent.state !== 'unknown') consumeAnonymousChoice()
      if (response.consent.state === 'denied') {
        rememberDenial(userId, false)
        state.value = 'denied'
      } else if (locallyDenied) {
        state.value = 'denied'
        error.value = 'Analytics is off on this device, but the account preference still needs to be saved. Retry to finish.'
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
        state.value = locallyDenied ? 'denied' : 'unknown'
        control()?.suspend(true)
        error.value = locallyDenied
          ? 'Analytics is off on this device, but the account preference still needs to be saved. Retry to finish.'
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
    if (next === 'denied') {
      rememberDenial(userId, true)
      state.value = 'denied'
      control()?.suspend()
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
        error.value = next === 'denied'
          ? 'Analytics is off on this device, but the account preference could not be saved. Retry to finish.'
          : 'Analytics could not be enabled. Retry when you are online.'
      }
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
    saving.value = false
    error.value = null
    control()?.suspend(true)
  }

  const adoptAnonymousChoiceForSignup = async () => {
    if (!ownerId.value || state.value !== 'unknown' || loading.value || anonymousConsumed.value) return false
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
    consumeAnonymousChoice()
    ownerId.value = null
    state.value = 'unknown'
    revision.value = 0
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
    enabled: computed(() => state.value === 'allowed'),
    denialPending: computed(() => Boolean(ownerId.value && state.value === 'denied' && isLocallyDenied(ownerId.value))),
    initializeAnonymous, refreshAccount, setAccountConsent, setAnonymousConsent,
    adoptAnonymousChoiceForSignup, clearIdentity, pauseForSessionResolution
  }
}
