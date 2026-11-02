import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { computed, ref, watch } from 'vue'

// Isolate Nuxt's per-request state and API boundary; exercise the real store.
const source = ts.transpileModule(readFileSync(new URL('../app/composables/useHomeData.ts', import.meta.url), 'utf8'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText

function harness() {
  const state = new Map<string, ReturnType<typeof ref>>()
  const app = {}
  const user = ref<{ id: string } | null>({ id: 'a' })
  const calls: Array<{ resolve: (value: unknown) => void; reject: (error: Error) => void }> = []
  const exports: any = {}
  new Function('require', 'exports', 'computed', 'watch', 'useState', 'useNuxtApp', 'useAppApi', 'useSupabaseUser', source)(
    () => ({ homePayloadSchema: { parse: (value: unknown) => value } }), exports, computed, watch,
    (key: string, initialize: () => unknown) => {
      if (!state.has(key)) state.set(key, ref(initialize()))
      return state.get(key)
    }, () => app,
    () => ({ fetchApi: () => new Promise((resolve, reject) => calls.push({ resolve, reject })) }),
    () => user
  )
  return { store: exports.useHomeData(), user, calls, state }
}

test('Home deduplicates the same date and reuses a fresh payload', async () => {
  const { store, calls } = harness()
  const first = store.refresh({ forDate: '2026-09-12' })
  const joined = store.refresh({ forDate: '2026-09-12' })
  assert.equal(calls.length, 1)
  calls[0]!.resolve({ forDate: '2026-09-12' })
  await Promise.all([first, joined])
  await store.refresh({ forDate: '2026-09-12' })
  assert.equal(calls.length, 1)
})

test('Home accepts only the latest requested date, including returning to an in-flight date', async () => {
  const { store, calls } = harness()
  const first = store.refresh({ forDate: '2026-09-11' })
  const second = store.refresh({ forDate: '2026-09-12' })
  const third = store.refresh({ forDate: '2026-09-11' })
  assert.equal(calls.length, 3)
  calls[2]!.resolve({ forDate: '2026-09-11', greetingName: 'newest' })
  await third
  calls[1]!.resolve({ forDate: '2026-09-12' })
  calls[0]!.resolve({ forDate: '2026-09-11', greetingName: 'older' })
  await Promise.all([first, second])
  assert.equal(store.payload.value.greetingName, 'newest')
})

test('Home clears immediately on account change and rejects the old response', async () => {
  const { store, calls, user } = harness()
  store.setPayload({ forDate: '2026-09-12' })
  const pending = store.refresh({ force: true, forDate: '2026-09-12' })
  user.value = { id: 'b' }
  assert.equal(store.payload.value, null)
  calls[0]!.resolve({ forDate: '2026-09-12' })
  await pending
  assert.equal(store.payload.value, null)
  assert.equal(store.ready.value, false)
})

test('Home keeps usable content when a silent refresh fails', async () => {
  const { store, calls } = harness()
  store.setPayload({ forDate: '2026-09-12' })
  const pending = store.refresh({ force: true, silent: true, forDate: '2026-09-12' })
  calls[0]!.reject(new Error('offline'))
  await assert.rejects(pending, /offline/)
  assert.equal(store.payload.value.forDate, '2026-09-12')
  assert.equal(store.ready.value, true)
  assert.equal(store.loading.value, false)
})

test('Home keeps a same-day local patch over an older response, but a new day replaces a patched yesterday', async () => {
  const { store, calls } = harness()
  store.setPayload({ forDate: '2026-09-12', journal: { summary: 'old' } })
  const sameDay = store.refresh({ force: true, forDate: '2026-09-12' })
  await new Promise(resolve => setTimeout(resolve, 2))
  store.patchJournal({ summary: 'typed' })
  calls[0]!.resolve({ forDate: '2026-09-12', journal: { summary: 'old' } })
  await sameDay
  assert.equal(store.payload.value.journal.summary, 'typed')

  const nextDay = store.refresh({ force: true, forDate: '2026-09-13' })
  await new Promise(resolve => setTimeout(resolve, 2))
  store.patchJournal({ summary: 'late save for yesterday' })
  calls[1]!.resolve({ forDate: '2026-09-13', journal: { summary: '' } })
  await nextDay
  assert.equal(store.payload.value.forDate, '2026-09-13')
})

test('Home treats a payload fetched before a successful write as stale', async () => {
  const { store, calls, state } = harness()
  const loaded = store.refresh({ forDate: '2026-09-12' })
  calls[0]!.resolve({ forDate: '2026-09-12' })
  await loaded
  await store.refresh({ forDate: '2026-09-12' })
  assert.equal(calls.length, 1)
  // useAppApi stamps this after any successful write.
  state.get('api.lastWriteAt')!.value = Date.now() + 1
  void store.refresh({ forDate: '2026-09-12' })
  assert.equal(calls.length, 2)
})
