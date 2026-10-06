import assert from 'node:assert/strict'
import test from 'node:test'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import { parse } from 'vue/compiler-sfc'
import { computed, effectScope, nextTick, reactive, ref, watch } from 'vue'
import * as motionTiming from '../app/types/habitMotion.ts'
import { HABIT_STATUS_LABELS } from '../lib/domain/homeHabits.ts'
import type { HabitResolutionMotion } from '../app/types/habitMotion.ts'

// Exercise the real Home mini-card state owner without a browser or Nuxt runtime.
const script = parse(readFileSync(new URL('../app/components/home/HomeHabitsCard.vue', import.meta.url), 'utf8')).descriptor.scriptSetup!.content
const compiled = ts.transpileModule(script.replaceAll('import.meta.client', 'true'), {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
}).outputText
type Bucket = 'due-today' | 'in-progress' | 'completed' | 'behind'
const item = (bucket: Bucket, progress: number) => ({ habitId: 'h', title: 'Walk', bucket, progressFill: progress / 100, progressTone: bucket === 'completed' ? 'success' : 'warning' })
function summary(bucket: Bucket, progress: number) {
  return {
    totalCount: 1,
    dueToday: bucket === 'due-today' ? [item(bucket, progress)] : [],
    inProgress: bucket === 'in-progress' ? [item(bucket, progress)] : [],
    completed: bucket === 'completed' ? [item(bucket, progress)] : [],
    behind: bucket === 'behind' ? [item(bucket, progress)] : []
  }
}
function motion(from: Bucket, to: Bucket, fromProgress: number, toProgress: number): HabitResolutionMotion {
  return {
    token: 1, habitId: 'h', dateKey: '2026-09-30', periodStart: '2026-09-30', periodEnd: '2026-09-30',
    fromProgress, toProgress, outcome: to === 'completed' ? 'completed' : to === 'behind' ? 'behind' : 'progress',
    before: { section: from, progress: fromProgress, tone: from === 'completed' ? 'success' : 'warning' },
    after: { section: to, progress: toProgress, tone: to === 'completed' ? 'success' : 'warning' }
  }
}
function harness(bucket: Bucket, progress: number, grouped = true, reducedMotion = false) {
  const props = reactive({ summary: summary(bucket, progress), resolutionMotions: {} as Record<string, HabitResolutionMotion>, showStatusFilters: grouped })
  const scope = effectScope()
  const cleanups: Array<() => void> = []
  const timers = new Map<number, () => void>()
  const timerDelays: number[] = []
  let nextTimer = 0
  const state = scope.run(() => new Function(
    'require', 'exports', 'ref', 'computed', 'watch', 'onBeforeUnmount', 'defineProps', 'defineEmits', 'withDefaults', 'window', 'setTimeout', 'clearTimeout',
    compiled + '\nreturn { displaySections, renderedSections, completionTransitions, inlineTransitions, progressFillStyle, resolutionMotionFor, finishResolution };'
  )(
    (id: string) => id.endsWith('/homeHabits') ? { HABIT_STATUS_LABELS } : motionTiming, {}, ref, computed, watch, (fn: () => void) => cleanups.push(fn), () => props, () => () => {}, (value: unknown) => value,
    { matchMedia: () => ({ matches: reducedMotion }) },
    (fn: () => void, delay: number) => { timerDelays.push(delay); timers.set(++nextTimer, fn); return nextTimer },
    (id: number) => timers.delete(id)
  ))!
  return { props, state, timerDelays, dispose: () => { cleanups.forEach(fn => fn()); scope.stop() } }
}

test('measured Due Today to Completed retains feedback with Windows reduced motion and either update order', async () => {
  for (const reducedMotion of [false, true]) {
    for (const grouped of [true, false]) {
      for (const summaryFirst of [false, true]) {
        const { props, state, timerDelays, dispose } = harness('due-today', 0, grouped, reducedMotion)
        try {
          props.summary = summary('completed', 100)
          if (summaryFirst) await nextTick()
          props.resolutionMotions = { h: motion('due-today', 'completed', 0, 100) }
          await nextTick()
          const held = state.displaySections.value.find((section: any) => section.key === 'due-today').items[0]
          assert.equal(state.resolutionMotionFor(held).outcome, 'completed')
          assert.equal(state.progressFillStyle(held)['--habit-resolution-fill-to'], '100%')
          assert.equal(state.displaySections.value.find((section: any) => section.key === 'completed').items.length, 0)
          assert.deepEqual(timerDelays, [motionTiming.HABIT_RESOLUTION_TIMEOUT_MS])
          props.summary = summary('completed', 100)
          await nextTick()
          assert.ok(state.completionTransitions.value.h)
          state.finishResolution('h', 1)
          await nextTick()
          assert.equal(state.displaySections.value.find((section: any) => section.key === 'completed').items.length, 1)
        } finally { dispose() }
      }
    }
  }
})

test('Due today to Ongoing runs the full fill/border hold before moving, grouped or flat', async () => {
  for (const grouped of [true, false]) {
    const { props, state, dispose } = harness('due-today', 0, grouped)
    try {
      props.summary = summary('in-progress', 25)
      props.resolutionMotions = { h: motion('due-today', 'in-progress', 0, 25) }
      await nextTick()
      const source = state.displaySections.value.find((section: any) => section.key === 'due-today')
      assert.equal(source.items.length, 1)
      assert.equal(state.displaySections.value.find((section: any) => section.key === 'in-progress').items.length, 0)
      const displayed = source.items[0]
      assert.equal(state.resolutionMotionFor(displayed).outcome, 'progress')
      assert.equal(state.progressFillStyle(displayed)['--habit-resolution-fill-duration'], `${motionTiming.HABIT_RESOLUTION_FILL_MS}ms`)
      assert.equal(state.progressFillStyle(displayed)['--habit-resolution-fill-from'], '0%')
      props.summary = summary('in-progress', 25) // Silent refresh must not discard feedback.
      await nextTick()
      assert.ok(state.completionTransitions.value.h)
      state.finishResolution('h', 999) // A stale animation cannot finish this one.
      assert.ok(state.completionTransitions.value.h)
      state.finishResolution('h', 1) // Only the complete border sequence releases it.
      await nextTick()
      assert.equal(state.displaySections.value.find((section: any) => section.key === 'in-progress').items.length, 1)
    } finally { dispose() }
  }
})

test('same-bucket partial progress gets feedback even if summary arrives before its motion', async () => {
  const { props, state, dispose } = harness('in-progress', 25)
  try {
    props.summary = summary('in-progress', 50)
    await nextTick()
    props.resolutionMotions = { h: motion('in-progress', 'in-progress', 25, 50) }
    await nextTick()
    assert.equal(state.inlineTransitions.value.h.fromProgress, 25)
    assert.equal(state.inlineTransitions.value.h.toProgress, 50)
    props.summary = summary('in-progress', 50)
    await nextTick()
    assert.equal(state.inlineTransitions.value.h.token, 1)
    state.finishResolution('h', 1)
    props.summary = summary('in-progress', 50)
    await nextTick()
    assert.equal(state.inlineTransitions.value.h, undefined)
  } finally { dispose() }
})
