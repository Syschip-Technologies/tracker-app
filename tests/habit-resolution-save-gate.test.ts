import assert from 'node:assert/strict'
import test from 'node:test'
import { useHabitResolutionSaveGate } from '../app/composables/useHabitResolutionSaveGate.ts'

const identity = { habitId: 'habit-1', dateKey: '2026-09-11' }

test('visual hold releases once after delayed save, and also on unchanged or failed close', () => {
  const events: string[] = []
  const gate = useHabitResolutionSaveGate(() => events.push('animate'), () => events.push('release'))
  const mutation = { ...identity, mutationId: 'save' }
  gate.begin(identity)
  gate.noteMutation(mutation)
  gate.finishOverlay()
  gate.markIdle(identity)
  assert.deepEqual(events, [])
  gate.settle(mutation, true)
  gate.markIdle(identity)
  assert.deepEqual(events, ['animate', 'release'])

  events.length = 0
  gate.begin(identity)
  gate.finishOverlay()
  assert.deepEqual(events, ['release'])

  events.length = 0
  gate.begin(identity)
  gate.noteMutation(mutation)
  gate.settle(mutation, false)
  gate.markIdle(identity)
  gate.finishOverlay()
  assert.deepEqual(events, ['release'])
})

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
