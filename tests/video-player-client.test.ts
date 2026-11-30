import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { parse as parseSfc } from 'vue/compiler-sfc'
import * as bufferHold from '../lib/media/videoBufferHold'
import { BUFFER_HOLD, bufferTargetSeconds, bufferedAhead, createFillRateMeter, shouldReleaseBufferHold } from '../lib/media/videoBufferHold'

// AppVideoPlayer's script, run against a fake Vidstack element (T0061 review F1): the viewer's intent, not the
// provider's readiness, decides playback.
function playerHarness(initial: { src: string; autoplay: boolean }) {
  const source = parseSfc(readFileSync(resolve(process.cwd(), 'app/components/ui/AppVideoPlayer.vue'), 'utf8')).descriptor.scriptSetup!.content
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText
  const props = reactive({ src: initial.src, poster: null as string | null, contentType: 'video/mp4', autoplay: initial.autoplay, playbackEnabled: true, mobile: true })
  const mounted: Array<() => unknown> = []
  const unmounted: Array<() => unknown> = []
  const emitted: string[] = []
  const scope = effectScope()
  const globals = {
    exports: {},
    require: (path: string) => (path.includes('videoBufferHold') ? bufferHold : { loadVideoPlayerRuntime: async () => undefined }),
    ref, computed, watch, nextTick,
    defineProps: () => props,
    defineEmits: () => (name: string) => { emitted.push(name) },
    defineExpose: () => undefined,
    onMounted: (fn: () => unknown) => mounted.push(fn),
    onBeforeUnmount: (fn: () => unknown) => unmounted.push(fn),
    getCapacitorNativePlatform: () => 'android'
  }
  const api = scope.run(() => new Function(...Object.keys(globals), `${code}
return { player, wantsPlayback, togglePlayback, handleCanPlay, handlePause, handlePlay, loading, centerVisible, started, handleWaiting, updateBufferHold, bufferHolding, bufferHoldProgress };`)(...Object.values(globals)))

  let resolvePlay: (() => void) | null = null
  const el = {
    autoplay: false,
    poster: '',
    src: undefined as unknown,
    dataset: {} as Record<string, string>,
    attributes: new Set<string>(),
    playCalls: 0,
    pauseCalls: 0,
    play() { this.playCalls += 1; return new Promise<void>((done) => { resolvePlay = done }) },
    pause() { this.pauseCalls += 1 },
    toggleAttribute(name: string, on: boolean) { if (on) this.attributes.add(name); else this.attributes.delete(name) },
    hasAttribute(name: string) { return this.attributes.has(name) },
    video: null as null | Record<string, unknown>,
    querySelector(this: { video: unknown }) { return this.video },
    subscribe: () => () => undefined
  }
  return {
    props, el, emitted, api,
    async mount() {
      api.player.value = el
      for (const fn of mounted) await fn()
      await nextTick()
    },
    finishPlay: async () => { resolvePlay?.(); resolvePlay = null; await new Promise(done => setTimeout(done, 0)) },
    stop: () => { for (const fn of unmounted) fn(); scope.stop() }
  }
}

test('a pause during a slow first load holds through can-play and a renewed signed URL', async () => {
  const h = playerHarness({ src: '/api/media/m1/display?access=t1', autoplay: true })
  try {
    await h.mount()
    assert.equal(h.api.wantsPlayback.value, true, 'autoplay is the initial intent')
    assert.equal(h.el.autoplay, true)
    const playsBefore = h.el.playCalls
    assert.ok(playsBefore >= 1, 'the start is requested')

    // The viewer taps the centre button (Pause) while the first response is still pending.
    h.api.togglePlayback()
    assert.equal(h.api.wantsPlayback.value, false)
    assert.equal(h.el.autoplay, false)
    const pausesAfterTap = h.el.pauseCalls
    await h.finishPlay()
    assert.ok(h.el.pauseCalls > pausesAfterTap, 'a start that resolves after Pause is paused again')

    h.api.handleCanPlay()
    await nextTick()
    assert.equal(h.el.playCalls, playsBefore, 'can-play does not restart it')

    // The signed URL renews: same item, new src. The provider's reload pause is not the viewer's.
    h.props.src = '/api/media/m1/display?access=t2'
    await nextTick(); await nextTick()
    h.api.handlePause()
    h.api.handleCanPlay()
    await nextTick()
    assert.equal(h.el.autoplay, false)
    assert.equal(h.el.playCalls, playsBefore, 'a renewed URL does not restart a paused video')

    // Play again by the viewer.
    h.api.togglePlayback()
    assert.equal(h.api.wantsPlayback.value, true)
    assert.equal(h.el.autoplay, true)
    assert.equal(h.el.playCalls, playsBefore + 1)
  } finally {
    h.stop()
  }
})

test('a renewed URL keeps a playing video playing, and a viewer pause after load ends the intent', async () => {
  const h = playerHarness({ src: '/api/media/m2/display?access=t1', autoplay: true })
  try {
    await h.mount()
    await h.finishPlay()
    h.api.handleCanPlay()
    h.api.handlePlay()
    h.props.src = '/api/media/m2/display?access=t2'
    await nextTick(); await nextTick()
    h.api.handlePause() // the provider reloading
    assert.equal(h.api.wantsPlayback.value, true, 'a reload pause between source and can-play is ignored')
    assert.equal(h.el.autoplay, true)
    h.api.handleCanPlay()
    await h.finishPlay()
    h.api.handlePause() // the viewer (native controls)
    assert.equal(h.api.wantsPlayback.value, false)
    assert.equal(h.el.autoplay, false)
  } finally {
    h.stop()
  }
})

// --- Slow connections: hold after a stall until the rest can play through (lib/media/videoBufferHold.ts) ---
const ranges = (...pairs: Array<[number, number]>) => ({
  length: pairs.length,
  start: (index: number) => pairs[index]![0],
  end: (index: number) => pairs[index]![1]
})

test('measures the buffer ahead within the range holding the playhead', () => {
  assert.equal(bufferedAhead(ranges([0, 4], [10, 20]), 2), 2)
  assert.equal(bufferedAhead(ranges([0, 4], [10, 20]), 12), 8)
  assert.equal(bufferedAhead(ranges([0, 4], [10, 20]), 6), 0)
  assert.equal(bufferedAhead(ranges(), 0), 0)
})

test('asks for enough buffer to reach the end without another stall', () => {
  // Half speed, planned at 0.425: 60 s left needs 60 * 0.575 + 1.5 = 36 s.
  assert.ok(Math.abs(bufferTargetSeconds(60, 0.5) - (36)) < 1e-6)
  // Fast enough to keep up: only the minimum.
  assert.equal(bufferTargetSeconds(60, 2), BUFFER_HOLD.minSeconds)
  // Never more than what is left, and a fixed amount when the duration is unknown.
  assert.equal(bufferTargetSeconds(2, 0.1), 2)
  assert.equal(bufferTargetSeconds(Infinity, 0.1), BUFFER_HOLD.unknownDurationSeconds)
  // An unmeasured rate plans with the cautious default.
  assert.ok(Math.abs(bufferTargetSeconds(60, null) - (60 * (1 - BUFFER_HOLD.unknownRate * BUFFER_HOLD.rateSafety) + 1.5)) < 1e-6)
})

test('estimates the fill rate over the recent window and restarts after a seek', () => {
  const meter = createFillRateMeter(5000)
  meter.sample(0, 10)
  meter.sample(500, 10.5)
  assert.equal(meter.rate(), null)
  meter.sample(2000, 12)
  assert.ok(Math.abs(meter.rate() - (1)) < 1e-6)
  meter.sample(6000, 14)
  // Samples older than the window drop out: (14 - 12) / 4 s.
  assert.ok(Math.abs(meter.rate() - (0.5)) < 1e-6)
  meter.sample(6100, 3)
  assert.equal(meter.rate(), null)
})

test('resumes at the target, when the rest is buffered, or when the buffer stops growing', () => {
  assert.equal(shouldReleaseBufferHold({ ahead: 36, remaining: 60, target: 36, idleMs: 0 }), true)
  assert.equal(shouldReleaseBufferHold({ ahead: 9.8, remaining: 10, target: 30, idleMs: 0 }), true)
  assert.equal(shouldReleaseBufferHold({ ahead: 10, remaining: 60, target: 36, idleMs: 0 }), false)
  assert.equal(shouldReleaseBufferHold({ ahead: 10, remaining: 60, target: 36, idleMs: BUFFER_HOLD.idleReleaseMs }), true)
  assert.equal(shouldReleaseBufferHold({ ahead: 1, remaining: 60, target: 36, idleMs: BUFFER_HOLD.idleReleaseMs }), false)
  assert.equal(shouldReleaseBufferHold({ ahead: 1, remaining: 60, target: 36, idleMs: BUFFER_HOLD.stuckReleaseMs }), true)
})

test('a stall while playing holds, paused with the intent kept, until the buffer target, then resumes once', async () => {
  const h = playerHarness({ src: '/api/media/m3/display?access=t1', autoplay: true })
  try {
    await h.mount()
    await h.finishPlay()
    h.api.handleCanPlay()
    h.api.handlePlay()
    h.api.started.value = true
    let end = 11
    const video = {
      currentTime: 10, duration: 70, pauseCalls: 0,
      buffered: { length: 1, start: () => 0, end: () => end },
      pause() { this.pauseCalls += 1; h.api.handlePause() }
    }
    h.el.video = video
    const playsBefore = h.el.playCalls
    h.api.handleWaiting()
    assert.equal(h.api.bufferHolding.value, true)
    assert.equal(video.pauseCalls, 1)
    assert.equal(h.api.wantsPlayback.value, true, 'the hold keeps the intent')
    assert.equal(h.api.loading.value, true)
    h.api.handleCanPlay()
    assert.equal(h.el.playCalls, playsBefore, 'can-play does not end the hold')
    // 60 s left at the unmeasured rate: far from the target, so it keeps holding.
    end = 20
    h.api.updateBufferHold()
    assert.equal(h.api.bufferHolding.value, true)
    assert.ok(h.api.bufferHoldProgress.value > 0 && h.api.bufferHoldProgress.value < 1)
    // Everything to the end buffered: resume.
    end = 70
    h.api.updateBufferHold()
    assert.equal(h.api.bufferHolding.value, false)
    assert.equal(h.el.playCalls, playsBefore + 1)
  } finally {
    h.stop()
  }
})

test('Pause during a hold ends it without resuming', async () => {
  const h = playerHarness({ src: '/api/media/m4/display?access=t1', autoplay: true })
  try {
    await h.mount()
    await h.finishPlay()
    h.api.handlePlay()
    h.api.started.value = true
    const video = {
      currentTime: 5, duration: 60, buffered: { length: 1, start: () => 0, end: () => 6 },
      pause() { h.api.handlePause() }
    }
    h.el.video = video
    h.api.handleWaiting()
    const playsBefore = h.el.playCalls
    h.api.togglePlayback()
    assert.equal(h.api.bufferHolding.value, false)
    assert.equal(h.api.wantsPlayback.value, false)
    h.api.updateBufferHold()
    assert.equal(h.el.playCalls, playsBefore)
  } finally {
    h.stop()
  }
})

test('a stall at the very end does not hold, so playback is never left paused', async () => {
  const h = playerHarness({ src: '/api/media/m5/display?access=t1', autoplay: true })
  try {
    await h.mount()
    await h.finishPlay()
    h.api.handleCanPlay()
    h.api.handlePlay()
    h.api.started.value = true
    let pauses = 0
    h.el.video = {
      currentTime: 69.9, duration: 70, paused: false,
      buffered: { length: 1, start: () => 0, end: () => 69.95 },
      pause() { pauses += 1 }
    }
    h.api.handleWaiting()
    assert.equal(h.api.bufferHolding.value, false)
    assert.equal(pauses, 0)
    assert.equal(h.api.wantsPlayback.value, true)
  } finally {
    h.stop()
  }
})

test('a hold whose pause event arrives after release still resumes and keeps the intent', async () => {
  const h = playerHarness({ src: '/api/media/m6/display?access=t1', autoplay: true })
  try {
    await h.mount()
    await h.finishPlay()
    h.api.handleCanPlay()
    h.api.handlePlay()
    h.api.started.value = true
    let end = 11
    const video = {
      currentTime: 10, duration: 70, paused: false, nativePlays: 0,
      buffered: { length: 1, start: () => 0, end: () => end },
      // Like the real element, the pause event is delivered later, as a task.
      pause() { this.paused = true; setTimeout(() => h.api.handlePause(), 0) },
      play() { this.paused = false; this.nativePlays += 1; return Promise.resolve() }
    }
    h.el.video = video
    h.api.handleWaiting()
    assert.equal(h.api.bufferHolding.value, true)
    end = 70
    h.api.updateBufferHold() // released before the pause event arrived
    assert.equal(h.api.bufferHolding.value, false)
    assert.equal(video.nativePlays, 1, 'the paused element itself is resumed')
    await new Promise(resolve => setTimeout(resolve, 5)) // the late pause event
    assert.equal(h.api.wantsPlayback.value, true, 'the hold\'s own pause never ends the intent')
  } finally {
    h.stop()
  }
})
