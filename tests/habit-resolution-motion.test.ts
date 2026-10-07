import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import {
  HABIT_RESOLUTION_FILL_MS,
  HABIT_RESOLUTION_OUTLINE_DELAY_MS,
  HABIT_RESOLUTION_OUTLINE_MS,
  HABIT_RESOLUTION_HANDOFF_MS,
  HABIT_RESOLUTION_TIMEOUT_MS,
  habitResolutionFillEase,
  getHabitResolutionTiming,
  MOBILE_HABIT_RESOLUTION_FILL_MS,
  MOBILE_HABIT_PROGRESS_FILL_MS,
  MOBILE_HABIT_DETAIL_FILL_MS
} from '../app/types/habitMotion.ts'

test('card feedback inherits rounded corners through the UI body and isolates decorative icons from the fill', () => {
  const card = readFileSync(new URL('../app/components/habits/HabitSummaryCard.vue', import.meta.url), 'utf8')
  const outline = readFileSync(new URL('../app/components/habits/HabitResolutionOutline.vue', import.meta.url), 'utf8')
  assert.match(card, /body: '[^']*rounded-\[inherit\][^']*'/)
  assert.equal((outline.match(/border-radius: inherit;/g) ?? []).length, 2)
  assert.match(outline, /box-sizing: border-box;/)
  const iconShell = card.slice(card.indexOf('const habitIconShellClass'), card.indexOf('const titleTooltip'))
  assert.match(iconShell, /bg-\[color:var\(--habit-topline-attention-accent\)\]/)
  assert.doesNotMatch(iconShell, /bg-\[color:var\(--home-panel-bg\)\]/)
  assert.doesNotMatch(iconShell, /activeResolutionMotion|animation|animate-/)
})

test('fill, outline and handoff are sequential; fallback cannot preempt the normal ending', () => {
  assert.ok(HABIT_RESOLUTION_FILL_MS > 0)
  assert.ok(HABIT_RESOLUTION_OUTLINE_DELAY_MS > HABIT_RESOLUTION_FILL_MS)
  assert.ok(HABIT_RESOLUTION_HANDOFF_MS > HABIT_RESOLUTION_OUTLINE_DELAY_MS + HABIT_RESOLUTION_OUTLINE_MS)
  assert.ok(HABIT_RESOLUTION_TIMEOUT_MS >= HABIT_RESOLUTION_HANDOFF_MS + 200)
})

test('mobile retains quicker fills while each outline finishes before handoff and fallback', () => {
  assert.equal(MOBILE_HABIT_RESOLUTION_FILL_MS, 420)
  assert.equal(MOBILE_HABIT_PROGRESS_FILL_MS, 320)
  assert.equal(MOBILE_HABIT_DETAIL_FILL_MS, 650)
  for (const fillMs of [MOBILE_HABIT_RESOLUTION_FILL_MS, MOBILE_HABIT_DETAIL_FILL_MS]) {
    const timing = getHabitResolutionTiming(true, fillMs)
    assert.ok(timing.fillMs < HABIT_RESOLUTION_FILL_MS)
    assert.ok(timing.outlineDelayMs > timing.fillMs)
    assert.ok(timing.handoffMs > timing.outlineDelayMs + timing.outlineMs)
    assert.ok(timing.timeoutMs >= timing.handoffMs + 200)
  }
  assert.equal(getHabitResolutionTiming().handoffMs, HABIT_RESOLUTION_HANDOFF_MS)
})

test('mobile fill starts gently and stays monotonic, symmetric and bounded', () => {
  assert.equal(habitResolutionFillEase(0), 0)
  assert.equal(habitResolutionFillEase(1), 1)
  assert.equal(habitResolutionFillEase(0.5), 0.5)
  assert.ok(habitResolutionFillEase(0.25) < 0.2)
  let previous = 0
  for (let step = 0; step <= 100; step += 1) {
    const fraction = step / 100
    const value = habitResolutionFillEase(fraction)
    assert.ok(value >= previous && value <= 1)
    assert.ok(Math.abs(value + habitResolutionFillEase(1 - fraction) - 1) < 1e-12)
    previous = value
  }
})
