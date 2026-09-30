import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { effectScope, nextTick, ref, watch } from 'vue'
import * as reminderDomain from '../lib/domain/reminders'

function deferred() {
  let resolve!: (value: any) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<any>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flushRequests = () => new Promise<void>(resolve => setImmediate(resolve))
function transpile(source: string) {
  return ts.transpileModule(source.replaceAll('import.meta.client', 'true').replaceAll('import.meta.hot', 'undefined'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
}

async function nativeHarness() {
  const source = readFileSync(resolve(process.cwd(), 'app/plugins/capacitor-native.client.ts'), 'utf8')
    .replace('  native.attachSafeAreaClass()', '  testExpose({ openReminderDestination });\n  native.attachSafeAreaClass()')
  const user = ref<any>({ id: 'a' }), scope = effectScope(), state = new Map<string, any>()
  const sessions: ReturnType<typeof deferred>[] = [], requests: Array<ReturnType<typeof deferred> & { path: string }> = [], routes: any[] = []
  const exports: any = {}
  let runtime: any, epoch = 0
  const globals = {
    exports, require: (name: string) => {
      if (name === '@capacitor/app') return { App: { addListener: async () => ({ remove: async () => {} }) } }
      if (name.includes('accountDeletionClient')) return {
        AccountClientOperationInvalidatedError: class extends Error {}, currentAccountClientEpoch: () => epoch
      }
      if (name.includes('reminders')) return reminderDomain
      return { todayKey: () => '2026-09-13' }
    },
    testExpose: (value: any) => { runtime = value }, defineNuxtPlugin: (fn: any) => fn,
    isCapacitorNativeRuntime: () => true,
    useNativeCapabilities: () => ({ attachSafeAreaClass() {}, configureStatusBar: async () => {},
      setupKeyboard: async () => [], registerPushIfAlreadyPermitted: async () => {} }),
    useColorMode: () => ref('light'), useRouter: () => ({ currentRoute: ref({ path: '/app', query: {} }),
      push: async (target: any) => { routes.push(target) } }),
    useSupabaseClient: () => ({ auth: { getSession: () => {
      const pending = deferred(); sessions.push(pending); return pending.promise
    } } }),
    useToast: () => ({ add() {} }), useAppApi: () => ({ fetchApi: (path: string) => {
      const pending = { ...deferred(), path }; requests.push(pending); return pending.promise
    } }),
    useHomeData: () => ({}), useUserPreferences: () => ({}), useTodayKeyState: () => ref('2026-09-13'),
    useSupabaseUser: () => user,
    useState: (key: string, initialize: () => any) => {
      if (!state.has(key)) state.set(key, ref(initialize()))
      return state.get(key)
    },
    watch: (...args: any[]) => scope.run(() => (watch as any)(...args)), window: { addEventListener() {} }
  }
  new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
  await exports.default({ hook() {} })
  const payload = reminderDomain.reminderNotificationDataSchema.parse({ destination: 'home', date: '2026-09-13',
    recordId: '', occurrenceId: crypto.randomUUID(), kind: 'checkin', sourceKind: '', routeVersion: 2 })
  return { runtime, payload, user, sessions, requests, routes, state, invalidate: () => { epoch += 1 }, close: () => scope.stop() }
}

test('native repeated taps await durable open observation before resolving and navigating', async () => {
  const h = await nativeHarness()
  try {
    const first = h.runtime.openReminderDestination(h.payload), second = h.runtime.openReminderDestination(h.payload)
    assert.equal(first, second)
    h.sessions[0]!.resolve({ data: { session: { user: { id: 'a' } } } })
    await flushRequests()
    assert.equal(h.requests.length, 1)
    assert.match(h.requests[0]!.path, /observe$/)
    assert.equal(h.routes.length, 0)
    assert.equal(h.state.get('native.reported-opened-reminder-occurrences').value.size, 0)
    h.requests[0]!.resolve({ ok: true })
    await flushRequests()
    assert.equal(h.state.get('native.reported-opened-reminder-occurrences').value.size, 1)
    assert.equal(h.state.get('native.opened-reminder-occurrences').value.size, 0)
    h.requests[1]!.resolve({ target: { path: '/app' }, unavailable: false })
    await Promise.all([first, second])
    assert.deepEqual(h.routes, [{ path: '/app' }])
    assert.equal(h.state.get('native.opened-reminder-occurrences').value.size, 1)
    const replay = h.runtime.openReminderDestination(h.payload)
    h.sessions[1]!.resolve({ data: { session: { user: { id: 'a' } } } })
    await replay
    assert.equal(h.requests.length, 2)
    assert.equal(h.routes.length, 1)
  } finally { h.close() }
})

test('native account changes during session lookup and resolver response cannot navigate', async () => {
  const h = await nativeHarness()
  try {
    const staleSession = h.runtime.openReminderDestination(h.payload)
    h.user.value = { id: 'b' }
    h.sessions[0]!.resolve({ data: { session: null } })
    await staleSession
    assert.equal(h.requests.length, 0)
    assert.equal(h.routes.length, 0)
    const staleResolver = h.runtime.openReminderDestination(h.payload)
    h.sessions[1]!.resolve({ data: { session: { user: { id: 'b' } } } })
    await flushRequests()
    h.requests[0]!.resolve({ ok: true })
    await flushRequests()
    h.invalidate()
    h.requests[1]!.resolve({ target: { path: '/app/story' }, unavailable: false })
    await staleResolver
    assert.equal(h.routes.length, 0)
  } finally { h.close() }
})

test('foreground reporting records Today transitions and native resume without counting auth refresh', async () => {
  const source = readFileSync(resolve(process.cwd(), 'app/plugins/retention-activity.client.ts'), 'utf8')
  const scope = effectScope(), user = ref<any>({ id: 'a' }), route = ref({ path: '/app/story' })
  const requests: any[] = [], exports: any = {}
  let clock = 1_000_000, navigate!: () => void, mounted!: () => Promise<void>, nativeState!: (event: { isActive: boolean }) => void
  let cleanup!: () => void, removed = false
  const globals = {
    exports, require: () => ({ App: { addListener: async (_name: string, callback: typeof nativeState) => {
      nativeState = callback
      return { remove: async () => { removed = true } }
    } } }), defineNuxtPlugin: (fn: any) => fn,
    useAppApi: () => ({ fetchApi: async (_path: string, options: any) => { requests.push(options.body) } }),
    useSupabaseUser: () => user,
    useRouter: () => ({ currentRoute: route, afterEach: (callback: () => void) => { navigate = callback; return () => {} } }),
    watch: (...args: any[]) => scope.run(() => (watch as any)(...args)),
    isCapacitorNativeRuntime: () => true, Date: { now: () => clock },
    document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    window: { addEventListener: (_name: string, callback: () => void) => { cleanup = callback } }
  }
  try {
    new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
    exports.default({ hook: (_name: string, callback: () => Promise<void>) => { mounted = callback } })
    await mounted()
    assert.deepEqual(requests, [{ surface: 'other' }])
    user.value = { id: 'a', refreshed: true }
    await nextTick()
    assert.equal(requests.length, 1)
    route.value = { path: '/app' }
    navigate()
    navigate()
    assert.deepEqual(requests, [{ surface: 'other' }, { surface: 'today' }])
    nativeState({ isActive: false })
    clock += 6 * 60_000
    navigate()
    assert.equal(requests.length, 2)
    nativeState({ isActive: true })
    assert.equal(requests.length, 3)
    cleanup()
    assert.equal(removed, true)
  } finally { scope.stop() }
})
