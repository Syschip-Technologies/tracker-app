import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { computed, readonly, ref } from 'vue'
import './pending-preferences.test'

function deferred() {
  let resolve!: (value: any) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<any>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}

function harness() {
  const states = new Map<string, any>(), storage = new Map<string, string>()
  const session = ref<any>(null)
  const requests: Array<ReturnType<typeof deferred> & { url: string; options: any }> = []
  const calls: unknown[][] = []
  let unavailable = false
  const acquisition = { source: 'newsletter', medium: 'email', campaign: 'launch', capturedAt: '2026-09-13T12:00:00.000Z' }
  const globals = {
    exports: {} as any, computed, readonly,
    useState: (key: string, initialize: () => any) => {
      if (!states.has(key)) states.set(key, ref(initialize()))
      return states.get(key)
    },
    useRuntimeConfig: () => ({ public: {} }), useSupabaseSession: () => session,
    useNuxtApp: () => ({ $analyticsControl: {
      activate: async (id: unknown) => { calls.push(['activate', id]) },
      suspend: (preserve: unknown) => calls.push(['suspend', preserve])
    } }),
    isCapacitorNativeRuntime: () => false,
    useAnalyticsAcquisition: () => ({ read: () => acquisition, clear: () => calls.push(['clear-acquisition']) }),
    localStorage: {
      getItem: (key: string) => { if (unavailable) throw Error('storage unavailable'); return storage.get(key) ?? null },
      setItem: (key: string, value: string) => { if (unavailable) throw Error('storage unavailable'); storage.set(key, value) },
      removeItem: (key: string) => { if (unavailable) throw Error('storage unavailable'); storage.delete(key) }
    },
    sessionStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    },
    $fetch: (url: string, options: any) => {
      const request = { ...deferred(), url, options }; requests.push(request); return request.promise
    }
  }
  const source = readFileSync(resolve(process.cwd(), 'app/composables/useAnalyticsConsent.ts'), 'utf8')
  const compiled = ts.transpileModule(source.replaceAll('import.meta.client', 'true'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
  new Function(...Object.keys(globals), compiled)(...Object.values(globals))
  const consent = globals.exports.useAnalyticsConsent()
  const authenticate = (id: string) => { session.value = { user: { id }, access_token: `${id}-token` } }
  return { consent, requests, calls, storage, authenticate, unavailable: (value: boolean) => { unavailable = value } }
}
const response = (state = 'unknown', revision = 0, source: string | null = null, deferralCount = 0) => ({ consent: { state, revision, source, deferralCount } })
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

test('offline opt-in is preserved across restart and syncs only after server confirmation', async () => {
  const first = harness(); first.authenticate('a')
  const initial = first.consent.refreshAccount('a'); first.requests[0]!.resolve(response()); await initial
  const enable = first.consent.setAccountConsent('allowed')
  assert.equal(first.consent.promptDismissed.value, true)
  first.requests[1]!.reject(Error('offline')); await enable
  assert.equal(first.consent.pendingChoice.value, 'allowed')
  assert.equal(first.consent.error.value, null)
  assert.equal(first.consent.enabled.value, false)
  const h = harness(); h.authenticate('a')
  for (const [key, value] of first.storage) h.storage.set(key, value)
  const resumed = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await flush()
  assert.equal(h.requests[1]!.options.method, 'PUT')
  assert.equal(h.requests[1]!.options.body.expectedRevision, 0)
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
  h.requests[1]!.resolve(response('allowed', 1, 'account')); await flush()
  h.requests[2]!.resolve({}); await resumed
  assert.equal(h.consent.pendingChoice.value, null)
  assert.equal(h.consent.enabled.value, true)
  assert.equal(h.storage.has('all-my-days:analytics-choice-pending:v1:a'), false)
})

test('lost opt-in response is confirmed by a read without replaying the write', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await initial
  const enable = h.consent.setAccountConsent('allowed'); h.requests[1]!.reject(Error('lost response')); await enable
  const sync = h.consent.refreshAccount('a'); h.requests[2]!.resolve(response('allowed', 1, 'account')); await flush()
  assert.equal(h.requests[3]!.options.method, 'POST', 'only the session handshake follows confirmation')
  h.requests[3]!.resolve({}); await sync
  assert.equal(h.consent.pendingChoice.value, null)
  assert.equal(h.consent.enabled.value, true)
})

test('queued opt-in never overwrites a newer remote denial', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await initial
  const enable = h.consent.setAccountConsent('allowed'); h.requests[1]!.reject(Error('offline')); await enable
  const sync = h.consent.refreshAccount('a'); h.requests[2]!.resolve(response('denied', 1, 'account')); await sync
  assert.equal(h.requests.length, 3)
  assert.equal(h.consent.pendingChoice.value, null)
  assert.equal(h.consent.state.value, 'denied')
  assert.match(h.consent.error.value!, /changed elsewhere/)
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
})

test('a new opt-out replaces a queued opt-in and retries once per sync opportunity', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await initial
  const enable = h.consent.setAccountConsent('allowed'); h.requests[1]!.reject(Error('offline')); await enable
  const disable = h.consent.setAccountConsent('denied'); h.requests[2]!.reject(Error('offline')); await disable
  assert.equal(h.consent.pendingChoice.value, 'denied')
  const sync = h.consent.refreshAccount('a'); h.requests[3]!.resolve(response()); await flush()
  assert.equal(h.requests[4]!.options.body.state, 'denied')
  h.requests[4]!.reject(Error('offline')); await sync
  assert.equal(h.requests.length, 5, 'no retry loop')
  assert.equal(h.consent.enabled.value, false)
  assert.equal(h.consent.pendingChoice.value, 'denied')
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
})

test('pending choices belong to their account and cannot be replaced by anonymous signup consent', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await initial
  const enable = h.consent.setAccountConsent('allowed'); h.requests[1]!.reject(Error('offline')); await enable
  h.storage.set('all-my-days:analytics-consent:v1', JSON.stringify({ state: 'denied', decidedAt: '2026-10-06', consumed: false }))
  assert.equal(await h.consent.adoptAnonymousChoiceForSignup(), false)
  assert.equal(h.consent.pendingChoice.value, 'allowed')
  h.authenticate('b')
  const switched = h.consent.refreshAccount('b'); h.requests[2]!.resolve(response('denied', 1)); await switched
  assert.equal(h.consent.pendingChoice.value, null)
  assert.equal(h.requests.length, 3)
  assert.equal(h.storage.has('all-my-days:analytics-choice-pending:v1:a'), true)
})

test('a server revision conflict does not repeatedly replay an opt-in', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await initial
  const enable = h.consent.setAccountConsent('allowed')
  h.requests[1]!.reject({ statusCode: 409, data: { data: { consent: { state: 'denied', revision: 1 } } } }); await enable
  assert.equal(h.consent.pendingChoice.value, null)
  assert.equal(h.consent.enabled.value, false)
  assert.match(h.consent.error.value!, /changed elsewhere/)
})

test('same-account refresh keeps confirmed prompt state stable, including on network failure', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('unknown', 2, 'account', 2)); await initial
  const refresh = h.consent.refreshAccount('a')
  assert.equal(h.consent.accountReady.value, true)
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.consent.deferralCount.value, 2)
  assert.equal(await h.consent.deferAccountConsent(), false)
  h.requests[1]!.reject(Error('offline')); await refresh
  assert.equal(h.consent.accountReady.value, true)
  assert.equal(h.consent.deferralCount.value, 2)
  h.authenticate('b')
  const switched = h.consent.refreshAccount('b')
  assert.equal(h.consent.accountReady.value, false)
  assert.equal(h.consent.deferralCount.value, 0)
  h.requests[2]!.resolve(response('denied', 1)); await switched
})

test('refresh never replaces a final decision with a temporary prompt opportunity', async () => {
  for (const state of ['allowed', 'denied']) {
    const h = harness(); h.authenticate('a')
    const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response(state, 1))
    if (state === 'allowed') { await flush(); h.requests[1]!.resolve({}) }
    await initial
    const nextRequest = h.requests.length
    const refresh = h.consent.refreshAccount('a')
    assert.equal(h.consent.state.value, state)
    assert.equal(h.consent.accountReady.value, true)
    h.requests[nextRequest]!.reject(Error('offline')); await refresh
    assert.equal(h.consent.enabled.value, false)
    if (state === 'allowed') assert.equal(h.consent.accountReady.value, false)
    else assert.equal(h.consent.state.value, 'denied')
  }
})

test('Not now stays dismissed on foreground refresh and resets only after sign-out', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await first
  assert.equal(h.consent.accountReady.value, true)
  const defer = h.consent.deferAccountConsent()
  assert.deepEqual(h.requests[1]!.options.body, { state: 'deferred', source: 'account', expectedRevision: 0 })
  assert.equal(await h.consent.deferAccountConsent(), false)
  h.requests[1]!.resolve(response('unknown', 1, 'account', 1)); assert.equal(await defer, true)
  assert.equal(h.consent.promptDismissed.value, true)
  const refresh = h.consent.refreshAccount('a'); h.requests[2]!.resolve(response('unknown', 1, 'account', 1)); await refresh
  assert.equal(h.consent.promptDismissed.value, true)
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
  await h.consent.clearIdentity()
  const again = h.consent.refreshAccount('a'); h.requests[3]!.resolve(response('unknown', 1, 'account', 1)); await again
  assert.equal(h.consent.promptDismissed.value, false)
  assert.equal(h.consent.deferralCount.value, 1)
})

test('incidental dismissal does not record a deferral or consent choice and survives refresh', async () => {
  const h = harness(); h.authenticate('a')
  const initial = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('unknown', 1, 'account', 1)); await initial
  h.consent.dismissPromptForSession()
  assert.equal(h.consent.promptDismissed.value, true)
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.consent.deferralCount.value, 1)
  assert.equal(h.requests.length, 1)
  const refresh = h.consent.refreshAccount('a'); h.requests[1]!.resolve(response('unknown', 1, 'account', 1)); await refresh
  assert.equal(h.consent.promptDismissed.value, true)
  await h.consent.clearIdentity()
  assert.equal(h.consent.promptDismissed.value, false)
})

test('third Not now uses the server denial and cannot override a different account', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('unknown', 2, 'account', 2)); await first
  const defer = h.consent.deferAccountConsent()
  h.requests[1]!.resolve(response('denied', 3, 'account', 3)); assert.equal(await defer, true)
  assert.equal(h.consent.state.value, 'denied')
  assert.equal(await h.consent.deferAccountConsent(), false)
  h.authenticate('b')
  const other = h.consent.refreshAccount('b'); h.requests[2]!.resolve(response()); await other
  assert.equal(h.consent.promptDismissed.value, false)
  assert.equal(h.consent.deferralCount.value, 0)
  const pending = h.consent.deferAccountConsent()
  h.authenticate('c')
  const switched = h.consent.refreshAccount('c'); h.requests[4]!.resolve(response()); await switched
  h.requests[3]!.resolve(response('unknown', 1, 'account', 1)); assert.equal(await pending, false)
  assert.equal(h.consent.promptDismissed.value, false)
})

test('lost deferral response is reconciled without another increment', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await first
  const defer = h.consent.deferAccountConsent()
  h.requests[1]!.reject(Error('response lost')); await flush()
  assert.equal(h.requests[2]!.options.method, undefined)
  h.requests[2]!.resolve(response('unknown', 1, 'account', 1)); assert.equal(await defer, true)
  assert.equal(h.consent.promptDismissed.value, true)
})

test('lookup failure is not a prompt opportunity and deferred accounts cannot adopt anonymous choices', async () => {
  const h = harness(); h.authenticate('a')
  const failed = h.consent.refreshAccount('a'); h.requests[0]!.reject(Error('offline')); await failed
  assert.equal(h.consent.accountReady.value, false)
  assert.equal(await h.consent.deferAccountConsent(), false)
  h.storage.set('all-my-days:analytics-consent:v1', JSON.stringify({ state: 'allowed', decidedAt: '2026-10-06', consumed: false }))
  const refreshed = h.consent.refreshAccount('a'); h.requests[1]!.resolve(response('unknown', 1, 'account', 1)); await refreshed
  assert.equal(await h.consent.adoptAnonymousChoiceForSignup(), false)
})

test('same-device anonymous signup preserves identity and sends only acquisition codes', async () => {
  const h = harness()
  await h.consent.setAnonymousConsent('allowed')
  h.calls.length = 0
  await h.consent.clearIdentity() // initial anonymous auth bootstrap is not logout
  assert.equal(h.calls.some(([name]) => name === 'suspend'), false)
  h.authenticate('a')
  const refresh = h.consent.refreshAccount('a')
  h.requests[0]!.resolve(response())
  await refresh
  assert.deepEqual(h.calls.find(([name]) => name === 'suspend'), ['suspend', true])
  const adopt = h.consent.adoptAnonymousChoiceForSignup()
  assert.equal(h.requests[1]!.options.body.source, 'anonymous')
  h.requests[1]!.resolve(response('allowed', 1, 'anonymous'))
  await flush()
  assert.deepEqual(h.requests[2]!.options.body, {
    mode: 'session', acquisition: { source: 'newsletter', medium: 'email', campaign: 'launch' }
  })
  h.requests[2]!.resolve({})
  assert.equal(await adopt, true)
})

test('stale revocation learns the current revision and remains retryable without storage', async () => {
  const h = harness(); h.authenticate('a')
  const refresh = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('denied', 1, 'account')); await refresh
  h.unavailable(true)
  const deny = h.consent.setAccountConsent('denied')
  h.requests[1]!.reject({ data: { data: { consent: { revision: 3 } } } })
  assert.equal(await deny, false)
  h.unavailable(false)
  assert.equal(h.consent.denialPending.value, true)
  const reload = h.consent.refreshAccount('a'); h.requests[2]!.resolve(response('allowed', 3, 'account')); await reload
  assert.equal(h.consent.state.value, 'denied')
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
  const retry = h.consent.setAccountConsent('denied')
  assert.equal(h.requests[3]!.options.body.expectedRevision, 3)
  h.requests[3]!.resolve(response('denied', 4, 'account')); assert.equal(await retry, true)
  assert.equal(h.consent.denialPending.value, false)
})

test('a failed foreground refresh cannot hide a pending revocation retry', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await first
  const deny = h.consent.setAccountConsent('denied'); h.requests[1]!.reject(Error('offline')); await deny
  const refresh = h.consent.refreshAccount('a'); h.requests[2]!.reject(Error('offline')); await refresh
  assert.equal(h.consent.state.value, 'denied')
  assert.equal(h.consent.denialPending.value, true)
  assert.equal(h.consent.loading.value, false)
})

test('account switching fences late preference saves and does not strand the settings switch', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response()); await first
  const saving = h.consent.setAccountConsent('allowed')
  assert.equal(await h.consent.refreshAccount('a'), false)
  h.authenticate('b')
  const second = h.consent.refreshAccount('b'); h.requests[2]!.resolve(response()); await second
  h.requests[1]!.resolve(response('allowed', 1, 'account')); assert.equal(await saving, false)
  assert.equal(h.consent.saving.value, false)
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
  assert.equal(await h.consent.adoptAnonymousChoiceForSignup(), false)
})

test('late session handshakes cannot clear the next account acquisition', async () => {
  const h = harness(); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('allowed', 1, 'anonymous')); await flush()
  h.authenticate('b')
  const second = h.consent.refreshAccount('b'); h.requests[2]!.resolve(response('denied', 1, 'account')); await second
  const clears = h.calls.filter(([name]) => name === 'clear-acquisition').length
  h.requests[1]!.resolve({}); await first
  assert.equal(h.calls.filter(([name]) => name === 'clear-acquisition').length, clears)
  await h.consent.clearIdentity()
  assert.equal(h.consent.state.value, 'unknown')
})

test('logout consumes an unused anonymous choice and offline opt-in fails closed', async () => {
  const h = harness(); await h.consent.setAnonymousConsent('allowed'); h.authenticate('a')
  const first = h.consent.refreshAccount('a'); h.requests[0]!.resolve(response('denied', 1, 'account')); await first
  assert.equal(JSON.parse([...h.storage.values()][0]!).consumed, true, 'account preference consumes the anonymous choice before logout or reload')
  await h.consent.clearIdentity(); h.calls.length = 0
  await h.consent.initializeAnonymous()
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.calls.length, 0)
  h.authenticate('b')
  const second = h.consent.refreshAccount('b'); h.requests[1]!.resolve(response()); await second
  assert.equal(await h.consent.adoptAnonymousChoiceForSignup(), false)
  const enable = h.consent.setAccountConsent('allowed'); h.requests[2]!.reject(Error('offline')); await enable
  assert.equal(h.consent.enabled.value, false)
  assert.equal(h.calls.some(([name]) => name === 'activate'), false)
})

test('native background and resume refresh consent independently of document visibility and remove late listeners', async () => {
  for (const disposeEarly of [false, true]) {
    const registration = deferred()
    const refresh = deferred()
    const calls: unknown[][] = []
    let listener!: (state: { isActive: boolean }) => void
    let cleanup!: () => void
    const globals = {
      exports: {},
      require: (name: string) => name === '@sentry/nuxt' ? { setUser() {} } : {
        App: { addListener: (name: string, callback: typeof listener) => { assert.equal(name, 'appStateChange'); listener = callback; return registration.promise } }
      },
      defineNuxtPlugin: (setup: () => void) => setup(),
      useSupabaseUser: () => ref({ sub: 'account-a' }),
      useAnalyticsConsent: () => ({
        pauseForSessionResolution: () => calls.push(['pause']),
        refreshAccount: (id: string) => { calls.push(['refresh', id]); return refresh.promise },
        adoptAnonymousChoiceForSignup: () => calls.push(['adopt']), clearIdentity() {}
      }),
      useAuthBootstrap: () => ({ ready: ref(true) }), watch() {},
      isCapacitorNativeRuntime: () => true,
      isOAuthPopupWindow: () => false,
      document: { visibilityState: 'hidden', addEventListener() {}, removeEventListener() {} },
      window: { addEventListener() {}, removeEventListener() {} },
      onScopeDispose: (callback: () => void) => { cleanup = callback }
    }
    const compiled = ts.transpileModule(readFileSync(resolve(process.cwd(), 'app/plugins/observability-user.client.ts'), 'utf8'), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
    }).outputText
    new Function(...Object.keys(globals), compiled)(...Object.values(globals))
    await flush()
    if (disposeEarly) cleanup()
    registration.resolve({ remove: async () => calls.push(['remove']) }); await flush()
    if (disposeEarly) {
      assert.deepEqual(calls, [['remove']])
      listener({ isActive: true }); assert.deepEqual(calls, [['remove']])
      continue
    }
    listener({ isActive: false }); listener({ isActive: true })
    assert.deepEqual(calls, [['pause'], ['refresh', 'account-a']])
    listener({ isActive: false }); refresh.resolve(true); await flush()
    assert.equal(calls.some(([name]) => name === 'adopt'), false, 'a backgrounded refresh cannot trigger signup adoption')
    cleanup(); await flush()
    assert.deepEqual(calls.at(-1), ['remove'])
  }
})
