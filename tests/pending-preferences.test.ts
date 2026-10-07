import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import ts from 'typescript'
import { ref } from 'vue'
import { userPreferencesSchema } from '../lib/domain/userPreferences'
import { readPendingPreferences, remainingPreferencePatch, writePendingPreferences } from '../app/utils/pendingPreferenceWrites'

function storageFixture() {
  const values = new Map<string, string>()
  return {
    values,
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value) },
    removeItem: (key: string) => { values.delete(key) }
  }
}

test('pending preferences survive reload, validate their shape and remain account-scoped', () => {
  const storage = storageFixture()
  assert.equal(writePendingPreferences('a', { theme: 'dark', weekStartsOn: 0 }, storage), true)
  assert.deepEqual(readPendingPreferences('a', storage), { theme: 'dark', weekStartsOn: 0 })
  assert.deepEqual(readPendingPreferences('b', storage), {})
  storage.values.set('tracker.user.preferences.pending.v1.a', '{broken')
  assert.deepEqual(readPendingPreferences('a', storage), {})
  storage.values.set('tracker.user.preferences.pending.v1.a', JSON.stringify({ theme: 'invalid' }))
  assert.deepEqual(readPendingPreferences('a', storage), {})
  assert.equal(writePendingPreferences('a', { theme: 'dark' }, null), false)
})

test('acknowledging a write preserves newer values and unrelated pending fields', () => {
  assert.deepEqual(remainingPreferencePatch({ theme: 'light', weekStartsOn: 0 }, { theme: 'dark' }),
    { theme: 'light', weekStartsOn: 0 })
  assert.deepEqual(remainingPreferencePatch({ theme: 'dark', weekStartsOn: 0 }, { theme: 'dark' }), { weekStartsOn: 0 })
})

function harness(available = true) {
  const storage = storageFixture()
  const requests: { body: any; resolve: (value: any) => void; reject: (value: any) => void }[] = []
  const globals = {
    authUserId: ref('a'), ownerGeneration: ref(0), writeSeq: ref(0), isSaving: ref(false),
    state: ref(userPreferencesSchema.parse({})), manualUpdatedAt: ref<string | null>(null),
    isDirty: ref(false), pendingPatch: ref<any>({}), unsyncedPatch: ref<any>({}),
    pendingWriteCount: ref(0), pendingServerPush: ref(false), pendingDurable: ref(false),
    isDemoMode: ref(false), nuxtApp: {},
    preferenceOwnerEpoch: () => String(globals.ownerGeneration.value),
    readPendingPreferences: (uid: string) => readPendingPreferences(uid, storage),
    writePendingPreferences: (uid: string, patch: any) => writePendingPreferences(uid, patch, available ? storage : null),
    remainingPreferencePatch, writeLocalCache() {}, cancelScheduledPersist() {},
    extractStatusCode: (failure: any) => failure.statusCode ?? null,
    captureHandledError() {}, console: { error() {} },
    appApi: { fetchApi: (_url: string, options: any) => new Promise((resolve, reject) => {
      requests.push({ body: options.body, resolve, reject })
    }) }
  }
  // Exercise the real persistence/queue bodies with only browser and Nuxt I/O mocked.
  const source = readFileSync('app/composables/useUserPreferences.ts', 'utf8')
  const slice = (start: string, end: string) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start)))
  const bodies = slice('  const mergePendingPatch =', '  const applyFonts =')
    + slice('  const performPreferencePush =', '  const persistDetectedStoryTimeZone =')
    + slice('  const persistNow =', '  if (shouldAttachSideEffects) {')
    + '\nreturn { persistNow, pushPreferences };'
  const compiled = ts.transpileModule(bodies.replaceAll('import.meta.client', 'true'), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 }
  }).outputText
  const api = new Function(...Object.keys(globals), compiled)(...Object.values(globals))
  return { ...globals, api, requests, storage }
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

test('offline settings save is durably accepted and a later retry clears pending status', async () => {
  const h = harness()
  const save = h.api.persistNow({ theme: 'dark' }); await flush()
  h.requests[0]!.reject(Error('offline'))
  assert.equal(await save, true)
  assert.deepEqual(readPendingPreferences('a', h.storage), { theme: 'dark' })
  assert.deepEqual(h.pendingPatch.value, { theme: 'dark' })
  const retry = h.api.persistNow(); await flush()
  assert.deepEqual(h.requests[1]!.body, { theme: 'dark' })
  h.requests[1]!.resolve({ prefs: h.state.value, updatedAt: '2026-10-06T00:00:00Z' }); await retry
  assert.deepEqual(h.unsyncedPatch.value, {})
  assert.deepEqual(readPendingPreferences('a', h.storage), {})
})

test('storage failures and definitive server rejection do not claim durable acceptance', async () => {
  for (const [available, error] of [[false, Error('offline')], [true, { statusCode: 400 }]] as const) {
    const h = harness(available)
    const save = h.api.persistNow({ theme: 'dark' }); await flush(); h.requests[0]!.reject(error)
    assert.equal(await save, false)
  }
})

test('newer edits win over failed or successful earlier writes', async () => {
  const h = harness()
  const first = h.api.persistNow({ theme: 'dark' }); await flush()
  const second = h.api.persistNow({ theme: 'light' })
  h.requests[0]!.reject(Error('offline')); await first; await flush()
  assert.deepEqual(h.requests[1]!.body, { theme: 'light' })
  assert.deepEqual(h.pendingPatch.value, { theme: 'light' })
  h.requests[1]!.resolve({ prefs: h.state.value, updatedAt: null }); await second
  assert.deepEqual(readPendingPreferences('a', h.storage), {})
})

test('late preference failures cannot populate a later account or a new session of the same account', async () => {
  for (const nextAccount of ['b', 'a']) {
    const h = harness()
    const save = h.api.persistNow({ theme: 'dark' }); await flush()
    h.authUserId.value = nextAccount
    h.ownerGeneration.value += 1
    h.pendingPatch.value = {}; h.unsyncedPatch.value = {}; h.pendingDurable.value = false
    h.requests[0]!.reject(Error('offline')); assert.equal(await save, false)
    assert.deepEqual(h.pendingPatch.value, {})
    assert.deepEqual(h.unsyncedPatch.value, {})
    assert.deepEqual(readPendingPreferences('a', h.storage), { theme: 'dark' })
    if (nextAccount === 'b') assert.deepEqual(readPendingPreferences('b', h.storage), {})
  }
})
