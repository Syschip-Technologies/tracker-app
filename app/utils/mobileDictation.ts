import { reactive } from 'vue'
import type { SpeechRecognitionPlugin, SpeechRecognitionPartialResultEvent, SpeechRecognitionListeningEvent, SpeechRecognitionErrorEvent } from '@capgo/capacitor-speech-recognition'
import type { PluginListenerHandle } from '@capacitor/core'
import type { MicrophoneLease } from './mobileMicrophoneLease'

export type DictationSurface = 'today_summary' | 'journal_summary' | 'journal_entry' | 'story_description' | 'weekly_reflection'
export type DictationFailure = 'permission_denied' | 'unavailable' | 'unsupported_language' | 'network' | 'busy' | 'start_timeout' | 'cleanup_timeout' | 'native_error'
export type DictationOutcome = 'completed' | 'failed' | 'cancelled' | 'no_speech' | 'interrupted'
export type DictationSnapshot = { identity: string; revision: string; position: number }
export type DictationInsertResult = 'inserted' | 'conflict' | 'too_long'
export type DictationTarget = {
  owner: string
  surface: DictationSurface
  identity: string
  revision: () => string
  capture: () => DictationSnapshot | null
  current: (snapshot: DictationSnapshot) => boolean
  insert: (snapshot: DictationSnapshot, text: string, atEnd: boolean) => DictationInsertResult
  fits?: (snapshot: DictationSnapshot, text: string, atEnd: boolean) => boolean
  rememberSelection?: () => void
}
export type DictationProvider = Pick<SpeechRecognitionPlugin,
  'available' | 'checkPermissions' | 'requestPermissions' | 'getSupportedLanguages' |
  'start' | 'stop' | 'forceStop' | 'addListener'>

export const DICTATION_POLICY = {
  bridgeMs: 10_000,
  utteranceMs: 60_000,
  stopMs: 2_000,
  forceStopMs: 1_000,
  finalTeardownMs: 2_000,
  maxCodePoints: 10_000
} as const

export function canonicalSpeechLocale(value: unknown): string | null {
  if (typeof value !== 'string' || !/^[A-Za-z]{2,8}(?:[-_][A-Za-z0-9]{2,8})*$/.test(value)) return null
  try { return Intl.getCanonicalLocales(value.replaceAll('_', '-'))[0] ?? null } catch { return null }
}

export function preferredSpeechLocales(values: unknown[]): string[] {
  return [...new Set(values.map(canonicalSpeechLocale).filter((value): value is string => !!value))]
}

export function dictationDurationBucket(ms: number) {
  return ms < 5_000 ? 'under_5s' : ms < 15_000 ? '5_to_15s' : ms < 30_000 ? '15_to_30s' : '30s_plus'
}

const measuredLanguages = new Set(['ar', 'bn', 'de', 'en', 'es', 'fa', 'fr', 'hi', 'id', 'it', 'ja', 'ko', 'mr', 'pt', 'ru', 'ta', 'te', 'th', 'tr', 'ur', 'vi', 'zh'])
export function speechLanguageCategory(locale: string | null) {
  const language = canonicalSpeechLocale(locale)?.split('-')[0]?.toLowerCase()
  return !language ? 'unknown' : measuredLanguages.has(language) ? language : 'other'
}

export function speechFailure(error: unknown): DictationFailure {
  const detail = typeof error === 'object' && error
    ? `${String((error as { code?: unknown }).code ?? '')} ${String((error as { message?: unknown }).message ?? '')}` : ''
  if (/LANGUAGE|LOCALE/i.test(detail)) return 'unsupported_language'
  if (/NETWORK|SERVER/i.test(detail)) return 'network'
  if (/PERMISSION|AUTHORIZ|denied microphone access/i.test(detail)) return 'permission_denied'
  if (/UNAVAILABLE|NOT_SUPPORTED|NO_RECOGNIZER|UNIMPLEMENTED|recognition is not available/i.test(detail)) return 'unavailable'
  return 'native_error'
}

type Session = {
  generation: number
  target: DictationTarget | null
  snapshot: DictationSnapshot | null
  surface: DictationSurface
  leaseToken: number
  plugin: DictationProvider | null
  handles: PluginListenerHandle[]
  nativeId: number | null
  ready: boolean
  stopped: boolean
  started: boolean
  startMetricSent: boolean
  cancelled: boolean
  outcome: DictationOutcome
  failure?: DictationFailure
  finalized: boolean
  ended: boolean
  startedAt: number
  preview: string
  tooLong: boolean
  language: string | null
  stopPromise: Promise<void> | null
  startTask: Promise<unknown> | null
  startFinished: boolean
  startTimedOut: boolean
  forceStopIssued: boolean
  signalTeardown: (() => void) | null
  utteranceTimer: ReturnType<typeof setTimeout> | null
  elapsedTimer: ReturnType<typeof setTimeout> | null
}

export type DictationDependencies = {
  provider: () => Promise<DictationProvider>
  lease: MicrophoneLease
  ownerId: () => string | null
  foreground: () => boolean
  now: () => number
  setTimeout: typeof globalThis.setTimeout
  clearTimeout: typeof globalThis.clearTimeout
  capture: (event: 'dictation_capability' | 'dictation_started' | 'dictation_ended' | 'dictation_completed', properties: Record<string, string>) => void
  platform: 'android' | 'ios' | 'unknown'
  policy?: Partial<Record<keyof typeof DICTATION_POLICY, number>>
}

export function createMobileDictationController(deps: DictationDependencies) {
  const policy = { ...DICTATION_POLICY, ...deps.policy }
  const state = reactive<{
    phase: 'idle' | 'requesting_permission' | 'starting' | 'listening' | 'settling' | 'recovery' | 'failed' | 'unavailable'
    owner: string | null
    preview: string
    failure: DictationFailure | null
    message: string
    elapsedMs: number
    blocked: boolean
    canAddAtEnd: boolean
  }>({ phase: 'idle', owner: null, preview: '', failure: null, message: '', elapsedMs: 0, blocked: false, canAddAtEnd: false })
  let generation = 0
  let active: Session | null = null
  let lastCapability: boolean | null = null
  let capabilityCache: { available: boolean; at: number } | null = null

  const safeCapture = (event: Parameters<DictationDependencies['capture']>[0], s: Session | null, extra: Record<string, string> = {}) => {
    try {
      deps.capture(event, {
        ...(s ? { surface: s.surface } : {}),
        platform: deps.platform,
        ...(s ? { duration_bucket: dictationDurationBucket(Math.max(0, deps.now() - s.startedAt)), language_category: speechLanguageCategory(s.language) } : {}),
        ...extra
      })
    } catch { /* metrics must never affect writing or native cleanup */ }
  }
  const rejectedAttempt = (target: DictationTarget, failure: DictationFailure, language: string | null) => safeCapture('dictation_ended', null, {
    surface: target.surface, outcome: 'failed', failure, duration_bucket: 'under_5s',
    language_category: speechLanguageCategory(language)
  })
  const bounded = async <T>(promise: Promise<T>, ms: number): Promise<T | null> => {
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      return await Promise.race([promise, new Promise<null>(resolve => { timer = deps.setTimeout(() => resolve(null), ms) })])
    } finally { if (timer) deps.clearTimeout(timer) }
  }
  const live = (s: Session) => active === s && s.generation === generation && !s.finalized
  const clearUtteranceTimer = (s: Session) => {
    if (s.utteranceTimer) deps.clearTimeout(s.utteranceTimer)
    s.utteranceTimer = null
    if (s.elapsedTimer) deps.clearTimeout(s.elapsedTimer)
    s.elapsedTimer = null
  }
  const removeHandles = async (s: Session) => {
    const handles = s.handles.splice(0)
    await bounded(Promise.all(handles.map(handle => handle.remove().catch(() => undefined))), policy.forceStopMs)
  }
  const reset = () => {
    state.phase = 'idle'; state.owner = null; state.preview = ''; state.failure = null
    state.message = ''; state.elapsedMs = 0; state.canAddAtEnd = false
  }
  const failureMessage = (failure: DictationFailure) => failure === 'permission_denied'
    ? 'Microphone or speech recognition access is denied or restricted. Check your device settings. You can still type.'
    : failure === 'unsupported_language'
      ? 'This language is unavailable. Choose another language or type.'
      : failure === 'network'
        ? 'The speech service could not connect. You can still type or try again.'
        : 'Dictation is unavailable. You can still type.'
  const endMetric = (s: Session, outcome: DictationOutcome, failure?: DictationFailure) => {
    if (s.ended) return
    s.ended = true
    safeCapture('dictation_ended', s, { outcome, ...(failure ? { failure } : {}) })
  }
  const markStarted = (s: Session) => {
    if (!s.started) s.startedAt = deps.now()
    s.started = true
    if (!s.startMetricSent) { s.startMetricSent = true; safeCapture('dictation_started', s) }
  }
  const validOwner = (s: Session) => {
    try { return !!s.target && !!s.snapshot && s.target.owner === deps.ownerId() && s.target.current(s.snapshot) } catch { return false }
  }
  const forgetContent = (s: Session) => {
    s.preview = ''
    s.target = null
    s.snapshot = null
    if (s.finalized && active === s) active = null
  }
  const insert = (s: Session, atEnd = false) => {
    if (!validOwner(s) || !s.target || !s.snapshot) return 'wrong_owner' as const
    if (!s.preview.trim()) return 'empty' as const
    let result: DictationInsertResult
    try { result = s.target.insert(s.snapshot, s.preview, atEnd) }
    catch { result = 'conflict' }
    if (result === 'inserted') {
      safeCapture('dictation_completed', s)
      const cleanupPending = state.blocked
      if (cleanupPending) { s.preview = ''; s.cancelled = true }
      reset()
      state.owner = s.target.identity
      state.phase = cleanupPending ? 'failed' : 'idle'
      state.message = cleanupPending
        ? 'Dictation added. Reopen the app before dictating again.'
        : 'Dictation added. You can edit the text.'
      forgetContent(s)
    } else {
      state.phase = 'recovery'
      if (result === 'conflict') state.canAddAtEnd = true
      state.message = result === 'too_long' ? 'The text is too long. Edit it to fit, or discard it.' : 'The field changed. Add the text at the end or discard it.'
    }
    return result
  }
  const release = async (s: Session) => {
    clearUtteranceTimer(s)
    s.finalized = true
    await removeHandles(s)
    deps.lease.release(s.leaseToken)
  }
  const confirmTeardown = (s: Session) => {
    if (!s.ready || !s.stopped) return
    s.signalTeardown?.()
    s.signalTeardown = null
    if (state.blocked && active === s && s.startFinished && !s.startTimedOut) {
      state.blocked = false
      deps.lease.unblock(s.leaseToken)
      state.failure = null
      if (!s.preview.trim()) state.phase = 'failed'
      state.message = s.cancelled ? '' : s.preview.trim()
        ? 'Dictation stopped. You can add the text or discard it.'
        : 'Dictation stopped. You can try again or type.'
      void release(s).then(() => {
        if (s.cancelled && active === s) reset()
        if (s.cancelled || !s.preview.trim()) forgetContent(s)
      })
    }
  }
  const awaitTeardown = (s: Session, timeoutMs: number) => s.ready && s.stopped
    ? Promise.resolve(true)
    : new Promise<boolean>(resolve => {
        let finished = false
        const timer = deps.setTimeout(() => { if (!finished) { finished = true; s.signalTeardown = null; resolve(false) } }, timeoutMs)
        s.signalTeardown = () => {
          if (finished) return
          finished = true; deps.clearTimeout(timer); resolve(true)
        }
      })
  const forceStopOnce = async (s: Session) => {
    if (s.forceStopIssued || !s.plugin) return
    s.forceStopIssued = true
    try { await bounded(s.plugin.forceStop({ timeout: policy.forceStopMs }), policy.forceStopMs + 250) }
    catch { /* native readiness remains authoritative */ }
  }

  const settle = async (s: Session, outcome: DictationOutcome, requestStop: boolean, failure?: DictationFailure) => {
    // User cancellation/interruption and native errors can arrive while Stop is settling.
    if (!s.stopPromise || outcome === 'cancelled' || outcome === 'interrupted' || outcome === 'failed') {
      s.outcome = outcome
      s.failure = failure
    }
    if (s.stopPromise) return s.stopPromise
    s.stopPromise = (async () => {
      if (!live(s)) return
      clearUtteranceTimer(s)
      if (!s.cancelled) state.phase = 'settling'
      if (!s.startTask && !s.started) {
        await release(s)
        if (active === s) { endMetric(s, s.cancelled ? 'cancelled' : s.outcome, s.failure); reset() }
        forgetContent(s)
        return
      }
      if (s.startTask && !s.startFinished) {
        // Recording can begin before the native start promise returns.
        if (requestStop && s.plugin) void bounded(Promise.resolve().then(() => s.plugin!.stop()), policy.stopMs).catch(() => undefined)
        let finished = false
        try { finished = s.startTimedOut ? false : await bounded(s.startTask.then(() => true), policy.bridgeMs) === true } catch { finished = true }
        if (!finished) {
          s.startTimedOut = true
          deps.lease.block(s.leaseToken)
          state.blocked = true
          state.phase = 'recovery'
          state.failure = 'cleanup_timeout'
          state.message = 'Dictation could not finish closing. You can type, but reopen the app before dictating again.'
          endMetric(s, 'failed', 'cleanup_timeout')
          void forceStopOnce(s)
          return
        }
      }
      const stopRequest = requestStop && !(s.ready && s.stopped) && (s.started || s.handles.length) && s.plugin
        ? bounded(Promise.resolve().then(() => s.plugin!.stop()), policy.stopMs).catch(() => null)
        : Promise.resolve(null)
      let tornDown = await awaitTeardown(s, policy.stopMs)
      await stopRequest
      if (!tornDown) {
        await forceStopOnce(s)
        tornDown = await awaitTeardown(s, policy.finalTeardownMs)
      }
      if (!tornDown) {
        deps.lease.block(s.leaseToken)
        state.blocked = true
        state.phase = 'recovery'
        state.failure = 'cleanup_timeout'
        state.message = 'Dictation could not finish closing. You can type, but reopen the app before dictating again.'
        endMetric(s, 'failed', 'cleanup_timeout')
        return
      }
      await release(s)
      if (active !== s) return
      const terminalOutcome = s.cancelled || !validOwner(s) ? 'cancelled'
        : s.outcome === 'completed' && !s.preview.trim() ? 'no_speech' : s.outcome
      endMetric(s, terminalOutcome, terminalOutcome === 'failed' ? s.failure : undefined)
      if (terminalOutcome === 'cancelled') { reset(); forgetContent(s); return }
      state.elapsedMs = Math.max(0, deps.now() - s.startedAt)
      state.preview = s.preview
      if (terminalOutcome === 'completed' && s.preview.trim() && !s.tooLong) {
        insert(s)
      } else if (s.preview.trim()) {
        state.phase = 'recovery'
        state.message = s.tooLong ? 'Dictation reached its text limit. Review the captured text before adding it.' : 'Dictation stopped. Add this text or discard it.'
      } else {
        state.phase = s.failure ? 'failed' : 'idle'
        state.failure = s.failure ?? null
        state.message = terminalOutcome === 'no_speech' ? 'No words heard. You can try again or type.'
          : s.failure ? failureMessage(s.failure)
            : terminalOutcome === 'interrupted' ? 'Dictation stopped. You can try again or type.' : ''
        forgetContent(s)
      }
    })()
    return s.stopPromise
  }

  const register = async (s: Session, plugin: DictationProvider, remaining: () => number) => {
    const add = async (task: Promise<PluginListenerHandle>) => {
      const handle = await bounded(task, remaining())
      if (!handle) {
        void task.then(late => late.remove()).catch(() => undefined)
        throw { code: 'START_TIMEOUT' }
      }
      s.handles.push(handle)
      if (!live(s) || s.cancelled || s.stopPromise) throw { code: 'CANCELLED' }
    }
    const partial = (event: SpeechRecognitionPartialResultEvent) => {
      if (!live(s) || s.cancelled || !s.started || state.phase === 'recovery') return
      const hypothesis = event.matches?.[0]
      if (typeof hypothesis !== 'string' || !hypothesis.trim()) return
      if ([...hypothesis].length > policy.maxCodePoints) {
        s.preview = [...hypothesis].slice(0, policy.maxCodePoints).join('')
        s.tooLong = true
        state.preview = s.preview
        state.message = 'Dictation reached its text limit. Review the captured text.'
        void settle(s, 'interrupted', true)
        return
      }
      s.preview = hypothesis
      state.preview = hypothesis
    }
    const listening = (event: SpeechRecognitionListeningEvent) => {
      if (!live(s)) return
      if (typeof event.sessionId === 'number') {
        if (s.nativeId !== null && s.nativeId !== event.sessionId) return
        s.nativeId = event.sessionId
      }
      if (event.state === 'startingListening' || event.state === 'started' || event.status === 'started') {
        s.ready = false
        s.stopped = false
      }
      if (!s.cancelled && (event.state === 'started' || event.status === 'started')) {
        markStarted(s)
        if (state.phase === 'starting') state.phase = 'listening'
      }
      if (event.state === 'stopped' || event.status === 'stopped') {
        s.stopped = true
        confirmTeardown(s)
        if (!s.stopPromise) {
          const failed = event.reason === 'error'
          const interrupted = event.reason === 'unknown'
          const noSpeech = failed && !s.preview.trim() && /NO_MATCH|NO_SPEECH|SPEECH_TIMEOUT/i.test(event.errorCode ?? '')
          void settle(s, noSpeech ? 'no_speech' : failed ? 'failed' : interrupted ? 'interrupted' : 'completed', false,
            failed && !noSpeech ? speechFailure({ code: event.errorCode }) : undefined)
        }
      }
    }
    const error = (event: SpeechRecognitionErrorEvent) => {
      if (!live(s) || (s.nativeId !== null && s.nativeId !== event.sessionId)) return
      s.nativeId ??= event.sessionId
      if (/NO_MATCH|NO_SPEECH|SPEECH_TIMEOUT/i.test(event.code) && !s.preview.trim()) {
        void settle(s, 'no_speech', true)
        return
      }
      void settle(s, 'failed', true, speechFailure(event))
    }
    try {
      await add(plugin.addListener('partialResults', partial))
      await add(plugin.addListener('listeningState', listening))
      await add(plugin.addListener('error', error))
      await add(plugin.addListener('readyForNextSession', event => {
        if (!live(s) || (s.nativeId !== null && s.nativeId !== event.sessionId)) return
        s.nativeId ??= event.sessionId
        s.ready = true
        confirmTeardown(s)
      }))
    } catch (error) {
      await removeHandles(s)
      throw error
    }
  }

  const probe = async (force = false) => {
    if (!force && capabilityCache && deps.now() - capabilityCache.at < 30_000) return capabilityCache.available
    try {
      const plugin = await bounded(deps.provider(), policy.bridgeMs)
      const available = !!plugin && !!(await bounded(plugin.available(), policy.bridgeMs))?.available
      capabilityCache = { available, at: deps.now() }
      if (lastCapability !== available) {
        lastCapability = available
        safeCapture('dictation_capability', null, { capability: available ? 'available' : 'unavailable' })
      }
      return available
    } catch {
      if (lastCapability !== false) {
        lastCapability = false
        safeCapture('dictation_capability', null, { capability: 'unavailable' })
      }
      capabilityCache = { available: false, at: deps.now() }
      return false
    }
  }
  const languages = async () => {
    try {
      const plugin = await bounded(deps.provider(), policy.bridgeMs)
      return preferredSpeechLocales(plugin ? (await bounded(plugin.getSupportedLanguages(), policy.bridgeMs))?.languages ?? [] : [])
    }
    catch { return [] }
  }
  const start = async (target: DictationTarget, language: string | null) => {
    if (active && (!active.finalized || state.phase === 'recovery')) {
      if (state.owner !== target.identity) rejectedAttempt(target, 'busy', language)
      return false
    }
    if (!active && !deps.lease.current()) state.blocked = false
    if (state.blocked || deps.lease.current()?.blocked) {
      rejectedAttempt(target, 'cleanup_timeout', language)
      state.blocked = true
      state.owner = target.identity
      state.phase = 'failed'
      state.failure = 'cleanup_timeout'
      state.message = 'The microphone could not be released. Reopen the app before dictating again. You can still type.'
      return false
    }
    const token = deps.lease.acquire('dictation')
    if (token === null) {
      rejectedAttempt(target, 'busy', language)
      state.owner = target.identity
      state.phase = 'failed'
      state.failure = 'busy'
      state.message = 'The microphone is already in use. Stop the other recording first.'
      return false
    }
    let snapshot: DictationSnapshot | null = null
    try { snapshot = target.capture() } catch { /* target is no longer mounted */ }
    if (!snapshot || target.owner !== deps.ownerId() || !deps.foreground()) {
      deps.lease.release(token); return false
    }
    const s: Session = { generation: ++generation, target, snapshot, surface: target.surface, outcome: 'completed', leaseToken: token, plugin: null, handles: [], nativeId: null,
      ready: false, stopped: false, started: false, startMetricSent: false, cancelled: false, finalized: false, ended: false,
      startedAt: deps.now(), preview: '', tooLong: false, language: canonicalSpeechLocale(language), stopPromise: null,
      startTask: null, startFinished: false, startTimedOut: false, forceStopIssued: false,
      signalTeardown: null, utteranceTimer: null, elapsedTimer: null }
    active = s
    state.owner = target.identity; state.phase = 'requesting_permission'; state.preview = ''; state.message = ''; state.failure = null; state.canAddAtEnd = false
    try {
      const plugin = await bounded(deps.provider(), policy.bridgeMs)
      if (!live(s)) return false
      if (!plugin) throw { code: 'START_TIMEOUT' }
      s.plugin = plugin
      const available = await bounded(plugin.available(), policy.bridgeMs)
      if (!live(s)) return false
      if (!available) throw { code: 'START_TIMEOUT' }
      if (!available.available) throw { code: 'UNAVAILABLE' }
      let permission = await bounded(plugin.checkPermissions(), policy.bridgeMs)
      if (!live(s)) return false
      if (!permission) throw { code: 'START_TIMEOUT' }
      if (permission.speechRecognition === 'prompt' || permission.speechRecognition === 'prompt-with-rationale') permission = await plugin.requestPermissions()
      if (!live(s)) return false
      if (permission.speechRecognition !== 'granted') throw { code: 'PERMISSION_DENIED' }
      if (!deps.foreground() || !validOwner(s)) { await cancel(); return false }
      state.phase = 'starting'
      const deadline = deps.now() + policy.bridgeMs
      const remaining = () => Math.max(0, deadline - deps.now())
      await register(s, plugin, remaining)
      if (!live(s) || s.cancelled || s.stopPromise) { if (!s.finalized) await release(s); return false }
      if (remaining() <= 0) throw { code: 'START_TIMEOUT' }
      const task = Promise.resolve().then(() => plugin.start({ popup: false, partialResults: true, maxResults: 1,
        addPunctuation: true, useOnDeviceRecognition: false, ...(s.language ? { language: s.language } : {}) }))
      s.startTask = task.finally(() => { s.startFinished = true })
      void s.startTask.then(async () => {
        if (!s.startTimedOut || active !== s) return
        s.startTimedOut = false
        if (s.ready && s.stopped) { confirmTeardown(s); return }
        if (s.forceStopIssued) {
          await bounded(plugin.stop(), policy.stopMs).catch(() => undefined)
          return
        }
        await forceStopOnce(s)
      }, () => {
        if (!s.startTimedOut || active !== s) return
        s.startTimedOut = false
        confirmTeardown(s)
        if (!s.ready || !s.stopped) void forceStopOnce(s)
      }).catch(() => undefined)
      const result = await bounded(s.startTask, remaining())
      if (!live(s) || s.cancelled || s.stopPromise) return false
      if (result === null) { s.startTimedOut = true; throw { code: 'START_TIMEOUT' } }
      markStarted(s)
      state.phase = 'listening'
      const tick = () => {
        if (!live(s) || state.phase !== 'listening') return
        state.elapsedMs = Math.max(0, deps.now() - s.startedAt)
        s.elapsedTimer = deps.setTimeout(tick, 1_000)
      }
      tick()
      s.utteranceTimer = deps.setTimeout(() => { void settle(s, 'completed', true) }, policy.utteranceMs)
      return true
    } catch (reason) {
      if (!live(s)) return false
      if (s.cancelled) { await settle(s, 'cancelled', true); return false }
      const failure = (reason as { code?: string })?.code === 'START_TIMEOUT' ? 'start_timeout' : speechFailure(reason)
      state.failure = failure
      endMetric(s, 'failed', failure)
      const preSessionRejection = s.startTask && s.startFinished && s.nativeId === null
        && (failure === 'permission_denied' || failure === 'unavailable')
      if (s.started || s.nativeId !== null || (s.startTask && !preSessionRejection)) await settle(s, 'failed', true, failure)
      else {
        await release(s)
        state.phase = failure === 'unavailable' ? 'unavailable' : 'failed'
        state.message = failureMessage(failure)
        forgetContent(s)
      }
      return false
    }
  }
  const stop = () => active && !active.finalized
    ? active.started ? settle(active, 'completed', true) : cancel()
    : Promise.resolve()
  const cancel = () => {
    const s = active
    if (!s) { reset(); return Promise.resolve() }
    s.cancelled = true
    forgetContent(s)
    state.preview = ''
    if (s.finalized) { reset(); return Promise.resolve() }
    if (!s.started && !s.handles.length) {
      endMetric(s, 'cancelled')
      reset()
      return release(s).then(() => forgetContent(s))
    }
    return settle(s, 'cancelled', true)
  }
  const interrupt = () => active && !active.finalized
    ? active.started || active.handles.length ? settle(active, 'interrupted', true) : cancel()
    : Promise.resolve()
  const discard = () => {
    if (state.phase !== 'recovery') return
    if (active) { if (state.blocked) active.cancelled = true; forgetContent(active) }
    reset()
    if (state.blocked) { state.phase = 'failed'; state.message = 'Reopen the app before dictating again.' }
  }
  const editPreview = (text: string) => {
    if (state.phase !== 'recovery' || !active || state.owner !== active.target?.identity) return
    active.preview = text
    state.preview = text
  }
  const addPreview = (atEnd = false) => active && state.phase === 'recovery' ? insert(active, atEnd) : 'empty'
  const canAddPreview = (atEnd = false) => {
    const s = active
    return !!s?.target && !!s.snapshot && state.phase === 'recovery' && !!s.preview.trim() && validOwner(s)
      && (atEnd || s.target.revision() === s.snapshot.revision)
      && (!s.target.fits || s.target.fits(s.snapshot, s.preview, atEnd))
  }
  const invalidateOwner = () => {
    void cancel()
    reset()
  }
  const disposeOwner = (identity: string) => { if (state.owner === identity || active?.target?.identity === identity) invalidateOwner() }
  const reconcileTarget = (identity: string) => {
    const s = active
    if (!s?.target || !s.snapshot || s.target.identity !== identity) return
    if (!validOwner(s)) { invalidateOwner(); return }
    if (s.target.revision() !== s.snapshot.revision) {
      state.canAddAtEnd = true
      if (!s.finalized) void settle(s, 'interrupted', true)
    }
  }
  const foregroundSession = () => { capabilityCache = null }
  const unavailableAttempt = (target: DictationTarget, language: string | null) => {
    rejectedAttempt(target, 'unavailable', language)
    state.owner = target.identity
    state.phase = 'unavailable'
    state.failure = 'unavailable'
    state.message = "Dictation isn't available on this device. You can still type."
  }
  return { state, probe, languages, start, stop, cancel, interrupt, discard, editPreview, addPreview, canAddPreview, invalidateOwner, disposeOwner, reconcileTarget, foregroundSession, unavailableAttempt }
}
