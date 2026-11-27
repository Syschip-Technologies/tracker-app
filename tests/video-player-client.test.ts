import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import { parse as parseSfc } from 'vue/compiler-sfc'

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
    require: () => ({ loadVideoPlayerRuntime: async () => undefined }),
    ref, computed, watch, nextTick,
    defineProps: () => props,
    defineEmits: () => (name: string) => { emitted.push(name) },
    defineExpose: () => undefined,
    onMounted: (fn: () => unknown) => mounted.push(fn),
    onBeforeUnmount: (fn: () => unknown) => unmounted.push(fn),
    getCapacitorNativePlatform: () => 'android'
  }
  const api = scope.run(() => new Function(...Object.keys(globals), `${code}
return { player, wantsPlayback, togglePlayback, handleCanPlay, handlePause, handlePlay, loading, centerVisible };`)(...Object.values(globals)))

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
    querySelector: () => null,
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
