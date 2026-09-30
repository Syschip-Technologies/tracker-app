import assert from 'node:assert/strict'
import test from 'node:test'
import {
  HABIT_RESOLUTION_FILL_MS,
  HABIT_RESOLUTION_OUTLINE_DELAY_MS,
  HABIT_RESOLUTION_OUTLINE_MS,
  HABIT_RESOLUTION_HANDOFF_MS,
  HABIT_RESOLUTION_TIMEOUT_MS,
  habitResolutionFillEase
} from '../app/types/habitMotion.ts'

test('fill, outline and handoff are sequential; fallback cannot preempt the normal ending', () => {
  assert.ok(HABIT_RESOLUTION_FILL_MS >= 1000)
  assert.ok(HABIT_RESOLUTION_OUTLINE_DELAY_MS > HABIT_RESOLUTION_FILL_MS)
  assert.ok(HABIT_RESOLUTION_HANDOFF_MS > HABIT_RESOLUTION_OUTLINE_DELAY_MS + HABIT_RESOLUTION_OUTLINE_MS)
  assert.ok(HABIT_RESOLUTION_TIMEOUT_MS >= HABIT_RESOLUTION_HANDOFF_MS + 200)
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
