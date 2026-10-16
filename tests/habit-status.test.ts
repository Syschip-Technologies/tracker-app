import assert from 'node:assert/strict'
import test from 'node:test'
import { habitSchema, habitEntrySchema, type Habit, type HabitEntry } from '../lib/domain/habits'
import { getHabitPeriodStatus } from '../lib/domain/habitProgress'
import { getHabitPeriodDecision, getHabitStreak, getHomeHabitStatusSummary, HABIT_STATUS_LABELS, toHomeHabitSummaryItem } from '../lib/domain/homeHabits'

const stamp = '2026-10-05T00:00:00Z'
const monday = '2026-10-05'
const saturday = '2026-10-10'
const sunday = '2026-10-11'

function habit(config: Record<string, unknown> = {}, overrides: Partial<Habit> = {}): Habit {
  return habitSchema.parse({
    id: 'habit', title: 'Synthetic habit', startDate: monday, missedEntryMode: 'neutral',
    createdAt: stamp, updatedAt: stamp,
    currentConfig: {
      id: 'config', habitId: 'habit', effectiveFrom: monday, createdAt: stamp, updatedAt: stamp,
      trackingMode: 'boolean', direction: 'at-least',
      boolean: { count: 3, interval: 1, unit: 'week', oncePerDay: true }, measured: null,
      ...config
    },
    ...overrides
  })
}

function entry(date: string, value: number | null, measured = false): HabitEntry {
  return habitEntrySchema.parse({
    id: date, habitId: 'habit', entryDate: date, valueCount: measured ? null : value,
    valueNumber: measured ? value : null, valueParts: null, note: null,
    createdAt: stamp, updatedAt: stamp
  })
}

function classify(h: Habit, entries: HabitEntry[], date: string) {
  const result = getHomeHabitStatusSummary(h, entries, date)
  assert.equal(result.statusLabel, HABIT_STATUS_LABELS[result.bucket])
  assert.equal(result.sectionLabel, result.statusLabel)
  return result
}

test('unreachable once-daily goals remain missed after partial progress and refresh', () => {
  const h = habit()
  for (const date of [saturday, sunday]) {
    for (const entries of [[], [entry(date, 1)], [entry(date, 0)]]) {
      const status = classify(h, entries, date)
      assert.equal(status.bucket, 'behind')
      const item = toHomeHabitSummaryItem(h, entries, date, 'Weekly', status)
      assert.equal(item.statusLabel, 'Missed')
      assert.equal(item.progressTone, 'error')
      assert.equal(classify(h, structuredClone(entries), date).bucket, 'behind')
    }
  }
})

test('once-daily deadline uses unused days and permits genuine correction/reset recovery', () => {
  const h = habit({ boolean: { count: 2, interval: 1, unit: 'week', oncePerDay: true } })
  assert.equal(classify(h, [], saturday).bucket, 'due-today')
  assert.equal(classify(h, [entry(saturday, 1)], saturday).bucket, 'in-progress')
  assert.equal(classify(h, [entry(saturday, 0)], saturday).bucket, 'behind')
  assert.equal(classify(h, [], saturday).bucket, 'due-today')
  assert.equal(classify(h, [entry('2026-10-09', 1), entry(saturday, 1)], saturday).bucket, 'completed')
})

test('a negative daily report does not fail a still-reachable multi-day goal', () => {
  const h = habit()
  assert.equal(classify(h, [entry(monday, 0)], monday).bucket, 'in-progress')
  const daily = habit({ boolean: { count: 1, interval: 1, unit: 'day', oncePerDay: true } })
  assert.equal(classify(daily, [], monday).bucket, 'due-today')
  assert.equal(classify(daily, [entry(monday, 0)], monday).bucket, 'behind')
  assert.equal(classify(daily, [entry(monday, 1)], monday).bucket, 'completed')
})

test('repeatable counts and measured goals remain due today after partial or zero reports', () => {
  const goals = [
    habit({ boolean: { count: 3, interval: 1, unit: 'day', oncePerDay: false } }),
    habit({ trackingMode: 'measured', boolean: null,
      measured: { category: 'count', everyCount: 10, cadenceInterval: 1, cadenceUnit: 'day' } }),
    habit({ trackingMode: 'measured', boolean: null,
      measured: { category: 'distance', unit: 'km', goalValue: 10, cadenceInterval: 1, cadenceUnit: 'day' } })
  ]
  for (const h of goals) {
    const measured = h.currentConfig!.trackingMode === 'measured' && h.currentConfig!.measured!.category !== 'count'
    for (const value of [null, 0, 1]) {
      assert.equal(classify(h, [entry(monday, value, measured)], monday).bucket, 'due-today')
    }
    assert.equal(classify(h, [entry(monday, h.currentConfig!.trackingMode === 'measured' ? 10 : 3, measured)], monday).bucket, 'completed')
  }
})

test('flexible count and measured cadence goals do not invent a daily maximum', () => {
  for (const unit of ['week', 'month'] as const) {
    const finalDate = unit === 'week' ? sunday : '2026-10-31'
    const previousDate = unit === 'week' ? saturday : '2026-10-30'
    const goals = [
      habit({ boolean: { count: 10, interval: 1, unit, oncePerDay: false } }),
      habit({ trackingMode: 'measured', boolean: null,
        measured: { category: 'distance', unit: 'km', goalValue: 1000, cadenceInterval: 1, cadenceUnit: unit } })
    ]
    for (const h of goals) {
      const report = entry(previousDate, 1, h.currentConfig!.trackingMode === 'measured')
      assert.equal(classify(h, [report], previousDate).bucket, 'in-progress')
      assert.equal(classify(h, [report], finalDate).bucket, 'due-today')
    }
  }
})

test('time goals compare numeric and parts reports in the configured units', () => {
  for (const direction of ['at-least', 'at-most'] as const) {
    const numeric = habit({ trackingMode: 'measured', direction, boolean: null,
      measured: { category: 'time', unit: 'min', timeFormat: 'minutes', goalValue: 30,
        cadenceInterval: 1, cadenceUnit: 'day' } })
    assert.equal(classify(numeric, [entry(monday, 15, true)], monday).bucket,
      direction === 'at-least' ? 'due-today' : 'in-progress')
    assert.equal(classify(numeric, [entry(monday, 30, true)], monday).bucket,
      direction === 'at-least' ? 'completed' : 'in-progress')
    const parts = habit({ trackingMode: 'measured', direction, boolean: null,
      measured: { category: 'time', timeFormat: 'hh:mm', goalParts: { hh: 0, mm: 30 },
        cadenceInterval: 1, cadenceUnit: 'day' } })
    const report = { ...entry(monday, null), valueParts: { hh: 0, mm: 30 } }
    assert.equal(classify(parts, [report], monday).bucket,
      direction === 'at-least' ? 'completed' : 'in-progress')
  }
})

test('limit habits stay ongoing on the last day and fail only above their cap', () => {
  const goals = [
    habit({ direction: 'at-most' }),
    habit({ direction: 'at-most', boolean: { count: 3, interval: 1, unit: 'day', oncePerDay: false } }),
    habit({ direction: 'at-most', trackingMode: 'measured', boolean: null,
      measured: { category: 'distance', unit: 'km', goalValue: 3, cadenceInterval: 1, cadenceUnit: 'week' } })
  ]
  for (const h of goals) {
    const measured = h.currentConfig!.trackingMode === 'measured'
    const finalDate = h.currentConfig!.boolean?.unit === 'day' ? monday : sunday
    assert.equal(classify(h, [], finalDate).bucket, 'due-today')
    for (const value of [0, 1, 3]) {
      assert.equal(classify(h, [entry(finalDate, value, measured)], finalDate).bucket, 'in-progress')
    }
    assert.equal(classify(h, [entry(finalDate, 4, measured)], finalDate).bucket, 'behind')
  }
})

test('daily avoid goal uses its effective zero cap and respects implicit-report policy', () => {
  const h = habit({ direction: 'at-most', boolean: { count: 1, interval: 1, unit: 'day', oncePerDay: true } })
  assert.equal(classify(h, [], monday).bucket, 'due-today')
  assert.equal(classify(h, [entry(monday, 0)], monday).bucket, 'in-progress')
  assert.equal(classify(h, [entry(monday, 1)], monday).bucket, 'behind')
  assert.equal(classify({ ...h, missedEntryMode: 'not-done' }, [], monday).bucket, 'in-progress')
})

test('closed windows use final outcomes and missing-report policy, not current progress', () => {
  for (const direction of ['at-least', 'at-most'] as const) {
    for (const missedEntryMode of ['neutral', 'not-done'] as const) {
      const h = habit({ direction }, { missedEntryMode })
      const outcome = (entries: HabitEntry[]) => getHabitPeriodDecision(h, entries,
        getHabitPeriodStatus(h, entries, sunday), '2026-10-12')
      const missing = outcome([])
      assert.equal(missing.undecided, missedEntryMode === 'neutral')
      assert.equal(outcome([entry(sunday, 1)]).successDecided, direction === 'at-most')
      assert.equal(outcome([entry(sunday, 1)]).failureDecided, direction === 'at-least')
      assert.equal(outcome([entry(sunday, 3)]).successDecided, true)
    }
  }
})

test('new windows do not inherit a missed previous window', () => {
  const h = habit()
  assert.equal(classify(h, [entry(sunday, 0)], sunday).bucket, 'behind')
  assert.equal(classify(h, [entry(sunday, 0)], '2026-10-12').bucket, 'in-progress')
})

test('cadence intervals and week preference use the actual reporting window', () => {
  for (const [unit, interval, lastDate] of [
    ['day', 3, '2026-10-07'], ['week', 2, '2026-10-18'], ['month', 2, '2026-12-04']
  ] as const) {
    const h = habit({ boolean: { count: 3, interval, unit, oncePerDay: true } })
    assert.equal(classify(h, [entry(lastDate, 1)], lastDate).bucket, 'behind')
    assert.equal(classify(h, [], monday).bucket, unit === 'day' ? 'due-today' : 'in-progress')
  }
  const h = habit({ boolean: { count: 1, interval: 1, unit: 'week', oncePerDay: true } })
  assert.equal(getHomeHabitStatusSummary(h, [], saturday, { weekStartsOn: 0 }).bucket, 'due-today')
  assert.equal(getHomeHabitStatusSummary(h, [], saturday, { weekStartsOn: 1 }).bucket, 'in-progress')
})

test('lifetime bounds, future, paused and unscored goals do not imply false outcomes', () => {
  const short = habit({}, { startDate: '2026-10-07', endDate: '2026-10-08' })
  assert.equal(classify(short, [], '2026-10-07').bucket, 'behind')
  assert.equal(classify(habit({}, { startDate: '2026-10-12' }), [], monday).bucket, 'in-progress')
  const paused = habit({}, { archivedAt: stamp,
    archivePeriods: [{ startedAt: stamp, startDate: monday, endedAt: null, endDate: null }] })
  assert.equal(classify(paused, [], monday).bucket, 'in-progress')
  assert.equal(classify(habit({}, { currentConfig: null }), [], monday).bucket, 'in-progress')
  const h = habit()
  const entries = [entry(monday, null)]
  assert.equal(classify(h, entries, monday).bucket, 'in-progress')
})

test('an undecided report today neither counts toward nor ends a daily streak; a decided failure does', () => {
  const days = ['2026-10-05', '2026-10-06', '2026-10-07', '2026-10-08', '2026-10-09']
  const today = '2026-10-10'
  const limit = habit({ direction: 'at-most', boolean: { count: 3, interval: 1, unit: 'day', oncePerDay: false } }, { missedEntryMode: 'not-done' })
  const kept = days.map(day => entry(day, 1))
  assert.equal(getHabitStreak(limit, kept, today), 5)
  assert.equal(getHabitStreak(limit, [...kept, entry(today, 1)], today), 5, 'within the limit today keeps the streak')
  assert.equal(getHabitStreak(limit, [...kept, entry(today, 4)], today), 0, 'over the limit today ends it')
  const target = habit({ boolean: { count: 3, interval: 1, unit: 'day', oncePerDay: false } }, { missedEntryMode: 'not-done' })
  const met = days.map(day => entry(day, 3))
  assert.equal(getHabitStreak(target, [...met, entry(today, 1)], today), 5, 'partial progress today keeps the streak')
  assert.equal(getHabitStreak(target, [...met, entry(today, 3)], today), 6, 'meeting today extends it')
})
