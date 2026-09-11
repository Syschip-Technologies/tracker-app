import assert from 'node:assert/strict'
import test from 'node:test'
import { useHabitResolutionSaveGate } from '../app/composables/useHabitResolutionSaveGate.ts'

const identity = { habitId: 'habit-1', dateKey: '2026-09-11' }

test('resolution waits for the overlay, latest save, and editor idle state', () => {
  const released: Array<typeof identity> = []
  const gate = useHabitResolutionSaveGate(value => released.push(value))
  const first = { ...identity, mutationId: 'first' }
  const final = { ...identity, mutationId: 'final' }

  gate.begin(identity)
  gate.noteMutation(first)
  gate.finishOverlay()
  gate.settle(first, true)
  assert.equal(released.length, 0)

  gate.noteMutation(final)
  gate.settle(final, true)
  assert.equal(released.length, 0)

  gate.markIdle(identity)
  assert.deepEqual(released, [identity])
})

test('failed and stale saves cannot release resolution feedback', () => {
  const released: Array<typeof identity> = []
  const gate = useHabitResolutionSaveGate(value => released.push(value))
  const latest = { ...identity, mutationId: 'latest' }

  gate.begin(identity)
  gate.noteMutation(latest)
  gate.settle({ ...identity, mutationId: 'stale' }, true)
  gate.finishOverlay()
  gate.markIdle(identity)
  assert.equal(released.length, 0)

  gate.settle(latest, false)
  assert.equal(released.length, 0)
})
