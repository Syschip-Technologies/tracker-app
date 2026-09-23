import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createMicrophoneLease } from '../app/utils/mobileMicrophoneLease'
import { createMobileDictationController, canonicalSpeechLocale, preferredSpeechLocales, speechFailure, speechLanguageCategory, type DictationDependencies, type DictationProvider } from '../app/utils/mobileDictation'
import { plainDictationTarget, spokenInsertion } from '../app/utils/mobileDictationText'
import { insertRichDictation, richDictationTarget } from '../app/utils/mobileDictationRich'
import { createDictationActivation } from '../app/utils/mobileDictationActivation'
import { useAnalytics } from '../app/composables/useAnalytics'
import { computed, ref } from 'vue'
import { sanitizeAnalyticsProperties } from '../lib/domain/analytics'
import { Schema } from '@tiptap/pm/model'
import { EditorState, TextSelection } from '@tiptap/pm/state'
import { history, undo } from '@tiptap/pm/history'
import type { Editor } from '@tiptap/core'
import { createLifeSetupRecorderController } from '../app/composables/useLifeSetupRecorder'

function fakeClock() {
  let now = 0
  let id = 0
  const timers = new Map<number, { at: number; callback: () => void }>()
  return {
    now: () => now,
    setTimeout: ((callback: () => void, ms: number) => {
      const token = ++id
      timers.set(token, { at: now + ms, callback })
      return token as unknown as ReturnType<typeof setTimeout>
    }) as typeof setTimeout,
    clearTimeout: ((token: ReturnType<typeof setTimeout>) => { timers.delete(Number(token)) }) as typeof clearTimeout,
    advance(ms: number) {
      now += ms
      while (true) {
        const due = [...timers].filter(([, timer]) => timer.at <= now).sort((a, b) => a[1].at - b[1].at)[0]
        if (!due) break
        timers.delete(due[0])
        due[1].callback()
      }
    }
  }
}

function harness(policy?: DictationDependencies['policy'], clock?: ReturnType<typeof fakeClock>) {
  const listeners = new Map<string, Set<(value: any) => void>>()
  const events: Array<{ name: string; properties: Record<string, string> }> = []
  let owner = 'account-a'
  let permission: 'granted' | 'prompt' | 'denied' = 'granted'
  let available = true
  let stopEmits = true
  let startCount = 0
  let stopCount = 0
  let nativeId = 1
  let foreground = true
  const emit = (name: string, value: unknown) => { for (const listener of listeners.get(name) ?? []) listener(value) }
  const provider: DictationProvider = {
    available: async () => ({ available }),
    checkPermissions: async () => ({ speechRecognition: permission }),
    requestPermissions: async () => ({ speechRecognition: permission === 'prompt' ? 'granted' : permission }),
    getSupportedLanguages: async () => ({ languages: [] }),
    start: async () => { startCount += 1; emit('listeningState', { state: 'started', sessionId: nativeId }); return {} },
    stop: async () => {
      stopCount += 1
      if (stopEmits) {
        emit('readyForNextSession', { sessionId: nativeId })
        emit('listeningState', { state: 'stopped', sessionId: nativeId })
      }
    },
    forceStop: async () => {
      emit('readyForNextSession', { sessionId: nativeId })
      emit('listeningState', { state: 'stopped', sessionId: nativeId })
    },
    addListener: async (name: string, callback: (value: any) => void) => {
      const set = listeners.get(name) ?? new Set()
      set.add(callback)
      listeners.set(name, set)
      return { remove: async () => { set.delete(callback) } }
    }
  } as DictationProvider
  const lease = createMicrophoneLease()
  const deps: DictationDependencies = {
    provider: async () => provider, lease, ownerId: () => owner, foreground: () => foreground,
    now: clock?.now ?? Date.now, setTimeout: clock?.setTimeout ?? setTimeout, clearTimeout: clock?.clearTimeout ?? clearTimeout, platform: 'android',
    capture: (name, properties) => { events.push({ name, properties }) }, policy
  }
  const controller = createMobileDictationController(deps)
  let value = 'BeforeAfter'
  const target = () => plainDictationTarget({
    owner, identity: `today_summary:${owner}:day`, surface: 'today_summary', limit: 500,
    element: () => null, value: () => value, update: next => { value = next }, currentIdentity: () => `today_summary:${owner}:day`
  })
  return { controller, provider, deps, lease, emit, events, target, get value() { return value }, set value(v: string) { value = v },
    get startCount() { return startCount }, get stopCount() { return stopCount },
    set owner(v: string) { owner = v }, set permission(v: typeof permission) { permission = v },
    set available(v: boolean) { available = v }, set stopEmits(v: boolean) { stopEmits = v },
    set nativeId(v: number) { nativeId = v }, set foreground(v: boolean) { foreground = v } }
}

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((ok, fail) => { resolve = ok; reject = fail })
  return { promise, resolve, reject }
}
const flush = () => new Promise<void>(resolve => setImmediate(resolve))

test('replacement hypotheses settle once after ready and stopped', async () => {
  const h = harness()
  assert.equal(await h.controller.start(h.target(), null), true)
  h.emit('partialResults', { matches: ['first'] })
  h.emit('partialResults', { matches: ['revised'] })
  h.emit('partialResults', { matches: [] })
  assert.equal(h.value, 'BeforeAfter')
  await h.controller.stop()
  assert.equal(h.value, 'BeforeAfter revised')
  assert.equal(h.events.filter(e => e.name === 'dictation_ended').length, 1)
  assert.equal(h.events.filter(e => e.name === 'dictation_completed').length, 1)
  assert.equal(h.lease.current(), null)
})

test('cancel never inserts and double start holds one microphone', async () => {
  const h = harness()
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['private words'] })
  assert.equal(await h.controller.start(h.target(), null), false)
  await h.controller.cancel()
  h.emit('partialResults', { matches: ['late'] })
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.startCount, 1)
  assert.equal(h.lease.current(), null)
})

test('changed source retains preview for explicit append', async () => {
  const h = harness()
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['spoken'] })
  h.value = 'Changed'
  await h.controller.stop()
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.value, 'Changed')
  assert.equal(h.controller.addPreview(true), 'inserted')
  assert.equal(h.value, 'Changed spoken')
})

test('permission denial and unavailable service retain typing', async () => {
  const h = harness()
  h.permission = 'denied'
  assert.equal(await h.controller.start(h.target(), null), false)
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.lease.current(), null)
  h.available = false
  assert.equal(await h.controller.probe(), false)
})

test('missing native plugin and restricted permission fail without a recognizer session', async () => {
  const h = harness()
  const missing = createMobileDictationController({ ...h.deps, provider: async () => { throw { code: 'UNAVAILABLE' } } })
  assert.equal(await missing.probe(), false)
  assert.equal(await missing.start(h.target(), null), false)
  assert.equal(h.lease.current(), null)
  h.provider.checkPermissions = async () => ({ speechRecognition: 'limited' })
  assert.equal(await h.controller.start(h.target(), null), false)
  assert.equal(h.startCount, 0)
  assert.equal(h.controller.state.failure, 'permission_denied')
})

test('native pre-session rejection releases the lease and maps only a fixed failure category', async () => {
  const h = harness()
  h.provider.start = async () => { throw new Error('Missing speech recognition permission.') }
  assert.equal(await h.controller.start(h.target(), null), false)
  assert.equal(h.controller.state.failure, 'permission_denied')
  assert.equal(h.lease.current(), null)
  assert.equal(speechFailure(new Error('Unsupported locale: private value')), 'unsupported_language')
  assert.equal(speechFailure(new Error('SECRET_CANARY')), 'native_error')
  assert.equal(JSON.stringify(h.events).includes('SECRET_CANARY'), false)
})

test('unsupported locale after native session creation gives a language choice without inserting', async () => {
  const h = harness()
  h.provider.start = async () => {
    h.emit('listeningState', { state: 'startingListening', sessionId: 1 })
    h.emit('error', { code: 'UNSUPPORTED_LOCALE', message: 'SECRET_CANARY', sessionId: 1 })
    h.emit('readyForNextSession', { sessionId: 1 })
    h.emit('listeningState', { state: 'stopped', reason: 'error', errorCode: 'UNSUPPORTED_LOCALE', sessionId: 1 })
    throw new Error('Unsupported locale: SECRET_CANARY')
  }
  assert.equal(await h.controller.start(h.target(), null), false)
  await flush()
  assert.equal(h.controller.state.phase, 'failed')
  assert.match(h.controller.state.message, /Choose another language/)
  assert.equal(h.lease.current(), null)
  assert.equal(JSON.stringify(h.events).includes('SECRET_CANARY'), false)
})

test('plain insertion preserves selected text, Unicode and limits', () => {
  assert.equal(spokenInsertion('helloWorld', 5, 'again').text, ' again ')
  assert.equal(spokenInsertion('你好世界', 2, '今天').text, '今天')
  assert.equal(spokenInsertion('مرحباالعالم', 5, 'يا').text, ' يا ')
  assert.equal(spokenInsertion('हैअच्छा', 2, 'बहुत').text, ' बहुत ')
  let value = 'abcDEF'
  const element = { selectionEnd: 3 } as HTMLTextAreaElement
  const previousDocument = (globalThis as any).document
  ;(globalThis as any).document = { activeElement: element }
  const target = plainDictationTarget({ owner: 'a', identity: 'x', surface: 'today_summary', limit: 12,
    element: () => element, value: () => value, update: next => { value = next }, currentIdentity: () => 'x' })
  const snapshot = target.capture()!
  assert.equal(target.insert(snapshot, 'Z', false), 'inserted')
  assert.equal(value, 'abc Z DEF')
  assert.equal(target.insert(snapshot, 'extra words', false), 'conflict')
  const next = target.capture()!
  assert.equal(target.insert(next, 'extra words', false), 'too_long')
  ;(globalThis as any).document = { activeElement: null }
  let appendValue = 'existing'
  const noCaret = plainDictationTarget({ owner: 'a', identity: 'no-caret', surface: 'today_summary', limit: 30,
    element: () => ({ selectionEnd: 0 }) as HTMLTextAreaElement, value: () => appendValue,
    update: nextValue => { appendValue = nextValue }, currentIdentity: () => 'no-caret' })
  assert.equal(noCaret.insert(noCaret.capture()!, 'new', false), 'inserted')
  assert.equal(appendValue, 'existing new')
  if (previousDocument === undefined) delete (globalThis as any).document
  else (globalThis as any).document = previousDocument
})

test('first-use acknowledgement works for this session when local storage is blocked', async () => {
  const h = harness()
  const activation = createDictationActivation({
    controller: h.controller, target: h.target, language: () => null,
    acknowledged: () => { throw new Error('storage blocked') },
    acknowledge: () => { throw new Error('storage blocked') }, message: () => {}, started: () => {}
  })
  await activation.start()
  assert.equal(activation.state.disclosure, true)
  assert.equal(h.startCount, 0)
  await activation.start(true)
  assert.equal(h.startCount, 1)
  assert.equal(activation.state.disclosure, false)
  await h.controller.cancel()
})

test('closing a control during capability discovery prevents a late native start', async () => {
  const h = harness()
  const capability = deferred<{ available: boolean }>()
  h.provider.available = () => capability.promise
  const activation = createDictationActivation({
    controller: h.controller, target: h.target, language: () => null,
    acknowledged: () => true, acknowledge: () => {}, message: () => {}, started: () => {}
  })
  const starting = activation.start()
  activation.invalidate()
  capability.resolve({ available: true })
  await starting
  assert.equal(h.startCount, 0)
  assert.equal(h.lease.current(), null)
})

test('editing during capability discovery requires a fresh attempt and caret', async () => {
  const h = harness()
  const capability = deferred<{ available: boolean }>()
  let message = ''
  h.provider.available = () => capability.promise
  const activation = createDictationActivation({
    controller: h.controller, target: h.target, language: () => null,
    acknowledged: () => true, acknowledge: () => {}, message: value => { message = value }, started: () => {}
  })
  const starting = activation.start()
  h.value = 'Manual edit'
  capability.resolve({ available: true })
  await starting
  assert.equal(h.startCount, 0)
  assert.equal(h.value, 'Manual edit')
  assert.match(message, /field changed/)
})

test('analytics consent blocks dictation events through the actual wrapper', () => {
  const root = globalThis as any
  const names = ['computed', 'useRuntimeConfig', 'useAnalyticsConsent', 'useNuxtApp']
  const previous = names.map(name => root[name])
  const consent = ref(false)
  const captures: unknown[] = []
  root.computed = computed
  root.useRuntimeConfig = () => ({ public: { analytics: { enabled: true } } })
  root.useAnalyticsConsent = () => ({ enabled: consent })
  root.useNuxtApp = () => ({ $posthog: () => ({ capture: (name: string, properties: unknown) => captures.push([name, properties]) }) })
  try {
    const analytics = useAnalytics()
    assert.equal(analytics.capture('dictation_completed', { surface: 'today_summary', transcript: 'SECRET_CANARY' }), false)
    assert.deepEqual(captures, [])
    consent.value = true
    assert.equal(analytics.capture('dictation_completed', { surface: 'today_summary', transcript: 'SECRET_CANARY' }), true)
    assert.deepEqual(captures, [['dictation_completed', { surface: 'today_summary' }]])
  } finally {
    names.forEach((name, index) => { if (previous[index] === undefined) delete root[name]; else root[name] = previous[index] })
  }
})

test('external revisions stop capture and offer explicit append without overwriting', async () => {
  const h = harness()
  const target = h.target()
  await h.controller.start(target, null)
  h.emit('partialResults', { matches: ['spoken'] })
  h.value = 'Remote edit'
  h.controller.reconcileTarget(target.identity)
  await flush()
  assert.equal(h.stopCount, 1)
  assert.equal(h.controller.state.canAddAtEnd, true)
  assert.equal(h.value, 'Remote edit')
  assert.equal(h.controller.addPreview(true), 'inserted')
  assert.equal(h.value, 'Remote edit spoken')
})

test('over-limit field recovery only enables Add after the whole insertion fits', async () => {
  const h = harness()
  h.value = 'x'.repeat(495)
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['too long'] })
  await h.controller.stop()
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.controller.canAddPreview(), false)
  h.controller.editPreview('fits')
  assert.equal(h.controller.canAddPreview(), true)
  assert.equal(h.controller.addPreview(), 'inserted')
  assert.equal(h.value.length, 500)
})

test('an overlong utterance stays recoverable and never silently inserts clipped text', async () => {
  const h = harness({ maxCodePoints: 4 })
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['🙂🙂🙂🙂🙂'] })
  await flush()
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.controller.state.preview, '🙂🙂🙂🙂')
  h.controller.editPreview('edited')
  assert.equal(h.controller.addPreview(), 'inserted')
  assert.equal(h.value, 'BeforeAfter edited')
})

test('locale and privacy allowlists reject arbitrary content', () => {
  assert.equal(canonicalSpeechLocale('pt_BR'), 'pt-BR')
  assert.deepEqual(preferredSpeechLocales(['bad locale', 'hi_IN', 'hi-IN']), ['hi-IN'])
  assert.equal(speechLanguageCategory('xx-ZZ'), 'other')
  const properties = sanitizeAnalyticsProperties('dictation_ended', {
    surface: 'today_summary', platform: 'android', outcome: 'failed', failure: 'network',
    language_category: 'unknown', duration_bucket: 'under_5s', transcript: 'SECRET_CANARY',
    native_error: 'SECRET_CANARY', record_id: 'SECRET_CANARY'
  })
  assert.deepEqual(properties, { surface: 'today_summary', platform: 'android', outcome: 'failed', failure: 'network', language_category: 'unknown', duration_bucket: 'under_5s' })
  assert.deepEqual(sanitizeAnalyticsProperties('dictation_completed', { surface: 'SECRET_CANARY', language_category: 'SECRET_CANARY' }), {})
  assert.deepEqual(sanitizeAnalyticsProperties('dictation_ended', { outcome: 'completed', failure: 'network', duration_bucket: 'under_10m' }), { outcome: 'completed' })
})

test('analytics transport failure cannot prevent final text insertion', async () => {
  const h = harness()
  const controller = createMobileDictationController({ ...h.deps, capture: () => { throw new Error('analytics unavailable') } })
  assert.equal(await controller.start(h.target(), null), true)
  h.emit('partialResults', { matches: ['safe text'] })
  await controller.stop()
  assert.equal(h.value, 'BeforeAfter safe text')
  assert.equal(h.lease.current(), null)
})

test('rich insertion is literal, keeps structure and undoes independently', () => {
  const schema = new Schema({
    nodes: {
      doc: { content: 'block+' },
      paragraph: { content: 'text*', group: 'block' },
      heading: { content: 'text*', group: 'block' },
      horizontal_rule: { group: 'block' },
      text: { group: 'inline' }
    },
    marks: { link: { attrs: { href: {} } } }
  })
  const doc = schema.node('doc', null, [
    schema.node('heading', null, [schema.text('Heading')]),
    schema.node('paragraph', null, [schema.text('Start '), schema.text('link', [schema.mark('link', { href: 'https://example.test' })]), schema.text(' end')])
  ])
  let state = EditorState.create({ doc, plugins: [history()] })
  const view = { get state() { return state }, dispatch(transaction: Parameters<typeof state.apply>[0]) { state = state.apply(transaction) } }
  const editor = { get state() { return state }, view } as unknown as Editor
  view.dispatch(state.tr.insertText('!', 1 + 'Heading'.length))
  const priorTyping = state.doc
  const position = 1 + 'Heading!'.length + 2 + 'Start '.length
  assert.equal(insertRichDictation(editor, position, '<b>*spoken*</b>'), true)
  assert.equal(state.doc.child(0).type.name, 'heading')
  assert.equal(state.doc.child(1).textContent, 'Start <b>*spoken*</b>link end')
  assert.equal(state.doc.child(1).child(0).marks.some(mark => mark.type.name === 'link'), false)
  assert.equal(state.doc.child(1).child(1).marks.some(mark => mark.type.name === 'link'), true)
  let undone = false
  undo(state, transaction => { state = state.apply(transaction); undone = true })
  assert.equal(undone, true)
  assert.equal(state.doc.eq(priorTyping), true)
  undo(state, transaction => { state = state.apply(transaction) })
  assert.equal(state.doc.eq(doc), true)

  view.dispatch(state.tr.insert(state.doc.content.size, schema.node('horizontal_rule')))
  assert.equal(insertRichDictation(editor, state.doc.content.size - 1, 'after divider', true), true)
  assert.equal(state.doc.lastChild?.type.name, 'paragraph')
  assert.equal(state.doc.lastChild?.textContent, 'after divider')
})

test('rich adapter retains a blurred caret and safely appends to a document ending in a divider', () => {
  const schema = new Schema({
    nodes: { doc: { content: 'block+' }, paragraph: { content: 'text*', group: 'block' }, horizontal_rule: { group: 'block' }, text: { group: 'inline' } },
    marks: { link: { attrs: { href: {} }, inclusive: false } }
  })
  const doc = schema.node('doc', null, [schema.node('paragraph', null, [schema.text('link', [schema.mark('link', { href: 'https://example.test' })])]), schema.node('horizontal_rule')])
  let state = EditorState.create({ doc })
  let focused = true
  const editor = { get state() { return state }, get isFocused() { return focused }, view: {
    get state() { return state }, dispatch(transaction: Parameters<typeof state.apply>[0]) { state = state.apply(transaction) }
  } } as unknown as Editor
  const target = richDictationTarget({ owner: 'a', identity: 'rich', editor: () => editor, currentIdentity: () => 'rich' })
  state = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 5)))
  target.rememberSelection()
  focused = false
  assert.equal(target.insert(target.capture()!, 'outside link', false), 'inserted')
  assert.equal(state.doc.firstChild?.lastChild?.marks.length, 0)
  const withoutCaret = richDictationTarget({ owner: 'a', identity: 'rich', editor: () => editor, currentIdentity: () => 'rich' })
  assert.equal(withoutCaret.insert(withoutCaret.capture()!, 'after divider', false), 'inserted')
  assert.equal(state.doc.lastChild?.textContent, 'after divider')
})

test('delayed stop accepts the last revision and waits for both teardown signals', async () => {
  const h = harness({ stopMs: 50 })
  h.provider.stop = async () => { /* Android settles later */ }
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['first'] })
  const stopping = h.controller.stop()
  await flush()
  h.emit('partialResults', { matches: ['final words'] })
  h.emit('readyForNextSession', { sessionId: 1 })
  assert.equal(h.value, 'BeforeAfter')
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  await stopping
  assert.equal(h.value, 'BeforeAfter final words')
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  assert.equal(h.events.filter(event => event.name === 'dictation_completed').length, 1)
})

test('words first delivered during Stop are inserted as ordinary completion', async () => {
  const h = harness()
  h.provider.stop = async () => {
    h.emit('partialResults', { matches: ['last words'] })
    h.emit('readyForNextSession', { sessionId: 1 })
    h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  }
  await h.controller.start(h.target(), null)
  await h.controller.stop()
  assert.equal(h.value, 'BeforeAfter last words')
  assert.equal(h.events.find(event => event.name === 'dictation_ended')?.properties.outcome, 'completed')
})

test('Cancel during Stop clears preview immediately and records cancellation', async () => {
  const h = harness()
  h.provider.stop = async () => {}
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['discard me'] })
  const stopping = h.controller.stop()
  const cancelling = h.controller.cancel()
  assert.equal(h.controller.state.preview, '')
  h.emit('partialResults', { matches: ['forced late words'] })
  h.emit('readyForNextSession', { sessionId: 1 })
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  await Promise.all([stopping, cancelling])
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.events.find(event => event.name === 'dictation_ended')?.properties.outcome, 'cancelled')
})

test('navigation during Stop retains words for a decision instead of auto-inserting', async () => {
  const h = harness()
  h.provider.stop = async () => {}
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['keep me'] })
  const stopping = h.controller.stop()
  const interrupted = h.controller.interrupt()
  h.emit('readyForNextSession', { sessionId: 1 })
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  await Promise.all([stopping, interrupted])
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.controller.state.preview, 'keep me')
})

test('natural end inserts once; native error with words keeps a recoverable preview', async () => {
  const h = harness()
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['naturally'] })
  h.emit('readyForNextSession', { sessionId: 1 })
  h.emit('listeningState', { state: 'stopped', reason: 'silence', sessionId: 1 })
  await flush()
  assert.equal(h.value, 'BeforeAfter naturally')
  assert.equal(h.events.filter(event => event.name === 'dictation_completed').length, 1)
  h.nativeId = 2
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['keep me'] })
  h.emit('readyForNextSession', { sessionId: 2 })
  h.emit('listeningState', { state: 'stopped', reason: 'error', errorCode: 'NETWORK', sessionId: 2 })
  await flush()
  assert.equal(h.value, 'BeforeAfter naturally')
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.controller.state.preview, 'keep me')
})

test('a fast native completion still records one start and one terminal result', async () => {
  const h = harness()
  h.provider.start = async () => {
    h.emit('listeningState', { state: 'started', sessionId: 1 })
    h.emit('partialResults', { matches: ['quick'] })
    h.emit('readyForNextSession', { sessionId: 1 })
    h.emit('listeningState', { state: 'stopped', reason: 'results', sessionId: 1 })
    return {}
  }
  await h.controller.start(h.target(), null)
  await flush()
  assert.equal(h.value, 'BeforeAfter quick')
  assert.equal(h.events.filter(event => event.name === 'dictation_started').length, 1)
  assert.equal(h.events.filter(event => event.name === 'dictation_ended').length, 1)
  assert.equal(h.events.filter(event => event.name === 'dictation_completed').length, 1)
})

test('cancel during the permission dialog prevents a late native start', async () => {
  const h = harness()
  const permission = deferred<{ speechRecognition: 'granted' }>()
  h.provider.checkPermissions = async () => ({ speechRecognition: 'prompt' })
  h.provider.requestPermissions = () => permission.promise
  const starting = h.controller.start(h.target(), null)
  await flush()
  await h.controller.cancel()
  permission.resolve({ speechRecognition: 'granted' })
  assert.equal(await starting, false)
  assert.equal(h.startCount, 0)
  assert.equal(h.lease.current(), null)
})

test('cancel during native start retains the lease until late start is stopped', async () => {
  const h = harness({ bridgeMs: 100 })
  const nativeStart = deferred<{}>()
  let called = false
  h.provider.start = () => { called = true; return nativeStart.promise }
  const starting = h.controller.start(h.target(), null)
  await flush()
  assert.equal(called, true)
  const cancelling = h.controller.cancel()
  assert.equal(h.lease.current()?.owner, 'dictation')
  nativeStart.resolve({})
  await cancelling
  assert.equal(await starting, false)
  assert.equal(h.stopCount, 1)
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.lease.current(), null)
})

test('stop during native start does not restore listening after teardown begins', async () => {
  const h = harness()
  const nativeStart = deferred<{}>()
  h.provider.start = () => nativeStart.promise
  const starting = h.controller.start(h.target(), null)
  await flush()
  const stopping = h.controller.stop()
  nativeStart.resolve({})
  await stopping
  assert.equal(await starting, false)
  assert.equal(h.controller.state.phase, 'idle')
  assert.equal(h.lease.current(), null)
})

test('start timeout blocks new capture until late start is force stopped', async () => {
  const clock = fakeClock()
  const h = harness({ bridgeMs: 10, stopMs: 5, forceStopMs: 5, finalTeardownMs: 5 }, clock)
  const nativeStart = deferred<{}>()
  h.provider.start = () => nativeStart.promise
  const starting = h.controller.start(h.target(), null)
  await flush()
  clock.advance(10)
  await flush()
  clock.advance(10)
  assert.equal(await starting, false)
  assert.equal(h.lease.current()?.blocked, true)
  nativeStart.resolve({})
  await flush()
  assert.equal(h.lease.current(), null)
  assert.equal(h.controller.state.blocked, false)
  assert.equal(h.value, 'BeforeAfter')
})

test('late start rejection with verified teardown releases a timed-out lease', async () => {
  const clock = fakeClock()
  const h = harness({ bridgeMs: 10 }, clock)
  const nativeStart = deferred<{}>()
  h.provider.start = () => nativeStart.promise
  const starting = h.controller.start(h.target(), null)
  await flush()
  clock.advance(10)
  assert.equal(await starting, false)
  h.emit('readyForNextSession', { sessionId: 1 })
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  nativeStart.reject(new Error('native start failed'))
  await flush()
  assert.equal(h.lease.current(), null)
  assert.equal(h.controller.state.blocked, false)
})

test('a hung start is stopped immediately and a later native restart is stopped again', async () => {
  const clock = fakeClock()
  const h = harness({ bridgeMs: 10 }, clock)
  const nativeStart = deferred<{}>()
  h.provider.start = () => {
    h.emit('listeningState', { state: 'started', sessionId: 1 })
    return nativeStart.promise
  }
  const starting = h.controller.start(h.target(), null)
  await flush()
  const cancelling = h.controller.cancel()
  await flush()
  assert.equal(h.stopCount, 1)
  clock.advance(10)
  await cancelling
  await starting
  assert.equal(h.lease.current()?.blocked, true)
  h.emit('listeningState', { state: 'started', sessionId: 1 })
  nativeStart.resolve({})
  await flush()
  assert.equal(h.stopCount, 2)
  assert.equal(h.lease.current(), null)
  assert.equal(h.value, 'BeforeAfter')
})

test('registration failure removes listeners and releases the lease', async () => {
  const h = harness()
  const original = h.provider.addListener.bind(h.provider)
  h.provider.addListener = ((name: string, callback: (value: any) => void) => {
    if (name === 'listeningState') return Promise.reject(new Error('SECRET_CANARY'))
    return original(name as any, callback as any)
  }) as DictationProvider['addListener']
  assert.equal(await h.controller.start(h.target(), null), false)
  assert.equal(h.startCount, 0)
  assert.equal(h.lease.current(), null)
  h.emit('partialResults', { matches: ['late'] })
  assert.equal(h.value, 'BeforeAfter')
})

test('a hung listener removal cannot leave the microphone or Stop spinner stuck', async () => {
  const clock = fakeClock()
  const h = harness({ forceStopMs: 5 }, clock)
  const original = h.provider.addListener.bind(h.provider)
  h.provider.addListener = (async (name: string, callback: (value: any) => void) => {
    const handle = await original(name as any, callback as any)
    return name === 'partialResults' ? { remove: () => new Promise<void>(() => {}) } : handle
  }) as DictationProvider['addListener']
  await h.controller.start(h.target(), null)
  const stopping = h.controller.stop()
  await flush()
  clock.advance(5)
  await stopping
  assert.equal(h.controller.state.phase, 'idle')
  assert.equal(h.lease.current(), null)
})

test('account replacement invalidates capture and old callbacks', async () => {
  const h = harness()
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['private'] })
  h.owner = 'account-b'
  h.controller.invalidateOwner()
  await flush()
  h.emit('partialResults', { matches: ['late'] })
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.controller.state.preview, '')
})

test('forced record replacement discards speech before a different record can bind', async () => {
  const h = harness()
  let identity = 'day-a'
  const target = plainDictationTarget({ owner: 'account-a', identity, surface: 'today_summary', limit: 500,
    element: () => null, value: () => h.value, update: value => { h.value = value }, currentIdentity: () => identity })
  await h.controller.start(target, null)
  h.emit('partialResults', { matches: ['old day'] })
  identity = 'day-b'
  h.controller.reconcileTarget('day-a')
  await flush()
  h.emit('partialResults', { matches: ['late old day'] })
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.controller.state.preview, '')
  assert.equal(h.lease.current(), null)
  assert.equal(h.events.filter(event => event.name === 'dictation_ended').length, 1)
})

test('failed teardown blocks another owner until native readiness is verified', async () => {
  const h = harness({ stopMs: 5, forceStopMs: 5, finalTeardownMs: 5 })
  h.stopEmits = false
  h.provider.forceStop = async () => {}
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['recoverable'] })
  await h.controller.stop()
  assert.equal(h.controller.state.blocked, true)
  assert.equal(h.lease.current()?.blocked, true)
  assert.equal(await h.controller.start(h.target(), null), false)
  h.controller.editPreview('reviewed')
  h.emit('partialResults', { matches: ['late forced words'] })
  assert.equal(h.controller.state.preview, 'reviewed')
  assert.equal(h.controller.addPreview(), 'inserted')
  assert.equal(h.value, 'BeforeAfter reviewed')
  assert.equal(h.lease.current()?.blocked, true)
  h.emit('readyForNextSession', { sessionId: 1 })
  h.emit('listeningState', { state: 'stopped', sessionId: 1 })
  await flush()
  assert.equal(h.lease.current(), null)
  assert.equal(h.controller.state.blocked, false)
})

test('lease tokens cannot release a newer microphone owner', () => {
  const lease = createMicrophoneLease()
  const old = lease.acquire('dictation')!
  assert.equal(lease.acquire('life_setup'), null)
  lease.release(old)
  const next = lease.acquire('life_setup')!
  lease.release(old)
  assert.deepEqual(lease.current(), { owner: 'life_setup', blocked: false })
  lease.block(next)
  lease.release(next)
  assert.equal(lease.current()?.blocked, true)
  lease.unblock(next)
  lease.release(next)
  assert.equal(lease.current(), null)
})

test('native Life Setup owns the same lease through pause and releases it after cancel', async () => {
  const lease = createMicrophoneLease()
  const recorder = {
    requestPermissions: async () => ({ recordAudio: 'granted' }),
    addListener: async () => ({ remove: async () => {} }),
    startRecording: async () => {},
    pauseRecording: async () => {},
    resumeRecording: async () => {},
    cancelRecording: async () => {},
    stopRecording: async () => ({ blob: new Blob(['audio'], { type: 'audio/mp4' }), duration: 1000 }),
    getRecordingStatus: async () => ({ status: 'RECORDING' })
  }
  const lifeSetup = createLifeSetupRecorderController({
    client: true, native: true, microphoneLease: lease, ownerUserId: () => 'account-a',
    getRecorder: async () => recorder as any, storage: null, document: null,
    addNativeAppStateListener: async () => ({ remove: async () => {} }),
    createObjectURL: () => 'blob:test', revokeObjectURL: () => {}
  })
  await lifeSetup.start()
  assert.equal(lifeSetup.status.value, 'recording', lifeSetup.error.value ?? '')
  assert.deepEqual(lease.current(), { owner: 'life_setup', blocked: false })
  await lifeSetup.pause()
  assert.equal(lease.current()?.owner, 'life_setup')
  const h = harness()
  const dictation = createMobileDictationController({ ...h.deps, lease })
  assert.equal(await dictation.start(h.target(), null), false)
  assert.equal(h.startCount, 0)
  await lifeSetup.cancel()
  assert.equal(lease.current(), null)
  assert.equal(await dictation.start(h.target(), null), true)
  await dictation.cancel()
  await lifeSetup.teardown()
})

test('Life Setup releases denied starts and blocks after failed native cancellation', async () => {
  const lease = createMicrophoneLease()
  let allowed = false
  let cancellationFails = false
  const recorder = {
    requestPermissions: async () => ({ recordAudio: allowed ? 'granted' : 'denied' }),
    addListener: async () => ({ remove: async () => {} }),
    startRecording: async () => {},
    cancelRecording: async () => { if (cancellationFails) throw new Error('cleanup failed') }
  }
  const lifeSetup = createLifeSetupRecorderController({
    client: true, native: true, microphoneLease: lease, ownerUserId: () => 'account-a',
    getRecorder: async () => recorder as any, storage: null, document: null,
    addNativeAppStateListener: async () => ({ remove: async () => {} })
  })
  await lifeSetup.start()
  assert.equal(lease.current(), null)
  allowed = true
  await lifeSetup.start()
  assert.equal(lease.current()?.owner, 'life_setup')
  cancellationFails = true
  await lifeSetup.teardown()
  assert.equal(lease.current()?.blocked, true)
  const h = harness()
  const dictation = createMobileDictationController({ ...h.deps, lease })
  assert.equal(await dictation.start(h.target(), null), false)
  assert.match(dictation.state.message, /Reopen the app/)
})

test('stale Life Setup stop callbacks cannot release a newer recording lease', async () => {
  const lease = createMicrophoneLease()
  const nativeStatus = deferred<{ status: string }>()
  let stoppedCallback!: (result: unknown) => void
  const recorder = {
    requestPermissions: async () => ({ recordAudio: 'granted' }),
    addListener: async (name: string, callback: (result: unknown) => void) => {
      if (name === 'recordingStopped') stoppedCallback = callback
      return { remove: async () => {} }
    },
    startRecording: async () => {}, cancelRecording: async () => {},
    getRecordingStatus: () => nativeStatus.promise
  }
  const lifeSetup = createLifeSetupRecorderController({
    client: true, native: true, microphoneLease: lease, ownerUserId: () => 'account-a', getRecorder: async () => recorder as any,
    storage: null, document: null, addNativeAppStateListener: async () => ({ remove: async () => {} }),
    createObjectURL: () => 'blob:test', revokeObjectURL: () => {}
  })
  await lifeSetup.start()
  stoppedCallback({ blob: new Blob(['audio'], { type: 'audio/mp4' }), duration: 1000 })
  await lifeSetup.cancel()
  await lifeSetup.start()
  nativeStatus.resolve({ status: 'INACTIVE' })
  await flush()
  assert.deepEqual(lease.current(), { owner: 'life_setup', blocked: false })
  assert.equal(lifeSetup.status.value, 'recording')
  await lifeSetup.teardown()
})

test('concurrent Life Setup cancel and teardown retain the lease until native cleanup finishes', async () => {
  const lease = createMicrophoneLease()
  const cleanup = deferred<void>()
  let cancelCalls = 0
  const recorder = {
    requestPermissions: async () => ({ recordAudio: 'granted' }), addListener: async () => ({ remove: async () => {} }),
    startRecording: async () => {}, cancelRecording: () => { cancelCalls += 1; return cleanup.promise }
  }
  const lifeSetup = createLifeSetupRecorderController({
    client: true, native: true, microphoneLease: lease, ownerUserId: () => 'account-a', getRecorder: async () => recorder as any,
    storage: null, document: null, addNativeAppStateListener: async () => ({ remove: async () => {} })
  })
  await lifeSetup.start()
  const cancelling = lifeSetup.cancel()
  const teardown = lifeSetup.teardown()
  await flush()
  assert.equal(cancelCalls, 1)
  assert.equal(lease.acquire('dictation'), null)
  cleanup.resolve()
  await Promise.all([cancelling, teardown])
  assert.equal(lease.current(), null)
})

test('no speech and network errors have safe outcomes without losing typing', async () => {
  const h = harness()
  await h.controller.start(h.target(), null)
  h.emit('error', { code: 'NO_MATCH', message: 'SECRET_CANARY', sessionId: 1 })
  await flush()
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.events.find(event => event.name === 'dictation_ended')?.properties.outcome, 'no_speech')
  h.nativeId = 2
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['usable'] })
  h.emit('error', { code: 'NETWORK', message: 'SECRET_CANARY', sessionId: 2 })
  await flush()
  assert.equal(h.controller.state.phase, 'recovery')
  assert.equal(h.value, 'BeforeAfter')
  assert.equal(h.controller.addPreview(), 'inserted')
  assert.equal(h.value, 'BeforeAfter usable')
  assert.equal(JSON.stringify(h.events).includes('SECRET_CANARY'), false)
})

test('time limit stops once; foreground return never starts another capture', async () => {
  const clock = fakeClock()
  const h = harness(undefined, clock)
  await h.controller.start(h.target(), null)
  h.emit('partialResults', { matches: ['within limit'] })
  clock.advance(60_000)
  await flush()
  assert.equal(h.value, 'BeforeAfter within limit')
  assert.equal(h.stopCount, 1)
  h.controller.foregroundSession()
  await flush()
  assert.equal(h.startCount, 1)
})

test('permission prompt only starts while the original target is foreground', async () => {
  const h = harness()
  const request = deferred<{ speechRecognition: 'granted' }>()
  h.provider.checkPermissions = async () => ({ speechRecognition: 'prompt-with-rationale' })
  h.provider.requestPermissions = () => request.promise
  const starting = h.controller.start(h.target(), null)
  await flush()
  h.foreground = false
  request.resolve({ speechRecognition: 'granted' })
  assert.equal(await starting, false)
  assert.equal(h.startCount, 0)
  assert.equal(h.lease.current(), null)
  h.foreground = true
  assert.equal(h.startCount, 0)
})

test('empty supported languages and invalid locale do not block a native attempt', async () => {
  const h = harness()
  assert.deepEqual(await h.controller.languages(), [])
  const originalStart = h.provider.start.bind(h.provider)
  let options: unknown = null
  h.provider.start = (value) => { options = value; return originalStart(value) }
  assert.equal(await h.controller.start(h.target(), 'bad locale'), true)
  assert.equal((options as { language?: string }).language, undefined)
  await h.controller.cancel()
})
