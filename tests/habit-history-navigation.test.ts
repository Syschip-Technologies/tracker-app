import assert from 'node:assert/strict'
import test from 'node:test'
import { habitHistoryWindow, adjacentHabitHistoryKey } from '../app/utils/habitHistoryNavigation.ts'

const periods = Array.from({ length: 20 }, (_, index) => ({ key: String(index) }))
const keys = (items: typeof periods) => items.map(item => item.key)

test('selection moves within a steady window and shifts minimally across either edge', () => {
  let window = habitHistoryWindow(periods, '19')
  assert.deepEqual(keys(window), ['13', '14', '15', '16', '17', '18', '19'])
  for (const key of ['18', '17', '16', '15', '14', '13']) {
    window = habitHistoryWindow(periods, key, 7, window.at(-1)?.key)
    assert.equal(window[0]?.key, '13')
    assert.equal(window.at(-1)?.key, '19')
  }
  window = habitHistoryWindow(periods, '12', 7, window.at(-1)?.key)
  assert.deepEqual(keys(window), ['12', '13', '14', '15', '16', '17', '18'])
  window = habitHistoryWindow(periods, '17', 7, window.at(-1)?.key)
  assert.equal(window[0]?.key, '12')
  window = habitHistoryWindow(periods, '19', 7, window.at(-1)?.key)
  assert.equal(window[0]?.key, '13')
})

test('batch prepends and metadata refresh preserve the window until navigation crosses its edge', () => {
  const loaded = periods.slice(13)
  const window = habitHistoryWindow(loaded, '13')
  assert.deepEqual(keys(habitHistoryWindow(periods, '13', 7, window.at(-1)?.key)), keys(window))
  const shifted = habitHistoryWindow(periods, '12', 7, window.at(-1)?.key)
  assert.deepEqual(keys(shifted), ['12', '13', '14', '15', '16', '17', '18'])
  const refreshed = periods.map(item => ({ ...item }))
  assert.deepEqual(keys(habitHistoryWindow(refreshed, '16', 7, shifted.at(-1)?.key)), keys(shifted))
})

test('short/empty history, jumping selections, missing anchors and skipped inactive periods', () => {
  assert.deepEqual(habitHistoryWindow([], '0'), [])
  assert.deepEqual(keys(habitHistoryWindow(periods.slice(0, 2), '0')), ['0', '1'])
  assert.deepEqual(keys(habitHistoryWindow(periods, '0', 7, '19')), ['0', '1', '2', '3', '4', '5', '6'])
  assert.deepEqual(keys(habitHistoryWindow(periods, '19', 7, '6')), ['13', '14', '15', '16', '17', '18', '19'])
  assert.equal(habitHistoryWindow(periods, '18', 7, 'removed').at(-1)?.key, '19')
  assert.equal(habitHistoryWindow(periods, 'removed', 7, '6').at(-1)?.key, '19')
  const inactive = periods.map(item => ({ ...item, isInactive: item.key === '12' }))
  assert.equal(adjacentHabitHistoryKey(inactive, '13', -1), '11')
  assert.equal(adjacentHabitHistoryKey(inactive, '11', 1), '13')
})
