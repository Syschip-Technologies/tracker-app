import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import test from 'node:test'
import ts from 'typescript'
import { computed, effectScope, nextTick, ref, watch } from 'vue'
import * as reminderDomain from '../lib/domain/reminders'
import * as weekStartDomain from '../lib/domain/weekStart'
import * as vue from 'vue'
import * as habitDomain from '../lib/domain/habits'
import { z } from 'zod'
import { parse as parseSfc } from 'vue/compiler-sfc'
import { Time } from '@internationalized/date'

function deferred() {
  let resolve!: (value: any) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<any>((yes, no) => { resolve = yes; reject = no })
  return { promise, resolve, reject }
}
const flushRequests = () => new Promise<void>(resolve => setImmediate(resolve))
function transpile(source: string) {
  return ts.transpileModule(source.replaceAll('import.meta.client', 'true').replaceAll('import.meta.hot', 'undefined'), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 }
  }).outputText
}

function habitReminderHarness(options: { native?: boolean; pushConfigured?: boolean; permission?: string } = {}) {
  const scope = effectScope(), user = ref<any>({ id: 'a' }), open = ref(true)
  const settings = ref<any>({ deliveryOptIn: false, timezone: 'Asia/Kolkata' })
  const weekStartsOn = ref<0 | 1>(0)
  const rows = ref<any[]>([]), calls: any[] = []
  const exports: any = {}
  let failSave: any = null, failLoad = false, denied = false, commitBeforeFailure = false
  let devicePermission = options.permission ?? 'prompt'
  let pendingPermission: ReturnType<typeof deferred> | null = null
  let pendingLoad: ReturnType<typeof deferred> | null = null
  let cacheOwner: string | null = null
  const reminders = {
    settings,
    getCachedSchedules: () => cacheOwner === user.value?.id ? rows.value : null,
    fetchSchedules: async () => {
      const owner = user.value?.id
      const pending = pendingLoad
      try {
        if (failLoad) throw new Error('offline')
        const result = pending ? await pending.promise : rows.value
        if (user.value?.id === owner) {
          cacheOwner = owner
          rows.value = result
        }
        return result
      } finally {
        if (pendingLoad === pending) pendingLoad = null
      }
    },
    createSchedule: async (input: any) => {
      calls.push(['create', input])
      if (failSave && !commitBeforeFailure) throw failSave
      const row = { ...input, id: 'schedule', revision: 1 }
      rows.value.push(row)
      if (failSave) throw failSave
      return row
    },
    updateSchedule: async (id: string, patch: any, revision: number) => {
      calls.push(['update', id, patch, revision])
      if (failSave) throw failSave
      const row = { ...rows.value[0], ...patch, revision: revision + 1 }
      rows.value = rows.value.map(existing => existing.id === id ? row : existing)
      return row
    },
    updateSettings: async (patch: any) => {
      calls.push(['consent', patch])
      if (patch.deliveryOptIn && !settings.value.deliveryOptIn) rows.value = rows.value.map(row => ({ ...row, revision: row.revision + 1 }))
      settings.value = { ...settings.value, ...patch }
    }
  }
  const globals = {
    exports, require: (name: string) => name === 'vue' ? vue : name.includes('weekStart') ? weekStartDomain : reminderDomain,
    useReminders: () => reminders, useSupabaseUser: () => user,
    useUserPreferences: () => ({ weekStartsOn }),
    useNativeCapabilities: () => ({ isNative: () => options.native !== false,
      isPushNotificationsConfigured: async () => options.pushConfigured !== false,
      checkPushPermissions: async () => ({ receive: devicePermission }),
      requestAndRegisterPushDevice: async () => {
        calls.push(['permission'])
        if (pendingPermission) await pendingPermission.promise
        devicePermission = denied ? 'denied' : 'granted'
        return denied ? { ok: false, reason: 'permission-denied' } : { ok: true }
      } })
  }
  new Function(...Object.keys(globals), transpile(readFileSync(resolve(process.cwd(), 'app/composables/useHabitReminderEditor.ts'), 'utf8')))(...Object.values(globals))
  const editor = scope.run(() => exports.useHabitReminderEditor(open))
  return { editor, user, open, settings, rows, calls, reminders, weekStartsOn,
    primeCache: () => { cacheOwner = user.value?.id },
    failSave: (value: any) => { failSave = value }, commitBeforeFailure: () => { commitBeforeFailure = true }, failLoad: () => { failLoad = true }, deny: () => { denied = true }, deferPermission: () => { pendingPermission = deferred(); return pendingPermission },
    deferLoad: () => { pendingLoad = deferred(); return pendingLoad }, close: () => scope.stop() }
}

test('reminder checkbox and segmented time input round-trip their canonical drafts', () => {
  function control(relative: string, model: ReturnType<typeof ref>, exposed: string) {
    const source = parseSfc(readFileSync(resolve(process.cwd(), relative), 'utf8')).descriptor.scriptSetup!.content
    const globals = { exports: {}, require: () => ({ Time }), computed,
      defineModel: () => model, defineProps: () => ({}), defineOptions: () => undefined, useMobileShellRuntime: () => ({ useMobileShell: ref(false) }) }
    return new Function(...Object.keys(globals), `${transpile(source)}\nreturn ${exposed};`)(...Object.values(globals))
  }
  const mode = ref('selected_days')
  const checkbox = control('app/components/reminders/HabitReminderModeControl.vue', mode, 'onlyWhenDue')
  assert.equal(checkbox.value, false)
  checkbox.value = true
  assert.equal(mode.value, 'when_due')
  checkbox.value = false
  assert.equal(mode.value, 'selected_days')
  mode.value = 'when_due'
  assert.equal(checkbox.value, true)

  const time = ref('20:30')
  const input = control('app/components/reminders/ReminderTimeInput.vue', time, 'value')
  assert.equal(input.value.hour, 20)
  assert.equal(input.value.minute, 30)
  for (const [hour, minute, expected] of [[0, 0, '00:00'], [9, 5, '09:05'], [23, 59, '23:59']] as const) {
    input.value = new Time(hour, minute)
    assert.equal(time.value, expected)
  }
  input.value = undefined
  assert.equal(time.value, '')
  assert.equal(input.value, undefined)
  time.value = 'bad'
  assert.equal(input.value, undefined)

  // AM/PM is its own tap control (Android keyboards can't change Reka's day-period segment, T0061).
  const clock = control('app/components/reminders/ReminderTimeInput.vue', time, '{ period, setPeriod }')
  for (const [from, next, expected] of [['07:45', 'PM', '19:45'], ['19:45', 'AM', '07:45'], ['00:05', 'PM', '12:05'],
    ['12:30', 'AM', '00:30'], ['09:00', 'AM', '09:00']] as const) {
    time.value = from
    clock.setPeriod(next)
    assert.equal(time.value, expected)
    assert.equal(clock.period.value, next)
  }
  time.value = ''
  clock.setPeriod('PM')
  assert.equal(time.value, '', 'no time to move')
})

test('habit reminder drafts default off, validate time/days, and request permission only explicitly', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    assert.equal(h.editor.enabled.value, false)
    assert.equal(h.editor.time.value, '20:30')
    assert.equal(h.editor.habitReminderMode.value, 'selected_days')
    assert.equal(h.editor.timezone.value, 'Asia/Kolkata')
    assert.equal(h.editor.dirty.value, false)
    h.editor.enabled.value = true
    assert.deepEqual(h.calls, [])
    for (const time of ['00:00', '06:00', '22:00', '23:59']) {
      h.editor.time.value = time
      assert.equal(h.editor.validationError.value, null)
    }
    h.editor.time.value = '24:00'
    assert.match(h.editor.validationError.value, /valid reminder time/)
    h.editor.time.value = '06:00'
    h.editor.daysOfWeek.value = []
    assert.match(h.editor.validationError.value, /at least one/)
    h.editor.daysOfWeek.value = [1, 3]
    h.deny()
    await h.editor.allowNotifications()
    assert.equal(h.settings.value.deliveryOptIn, false)
    assert.match(h.editor.permissionMessage.value, /still save/)
    await h.editor.save('habit', async () => ({ id: 'habit' }))
    assert.equal(h.calls.filter(call => call[0] === 'create').length, 1)
    assert.equal(h.calls.find(call => call[0] === 'create')[1].time, '06:00')
    assert.equal(h.calls.filter(call => call[0] === 'consent').length, 0)
  } finally { h.close() }
})

test('turning a habit reminder on asks for notifications only when this device or the account cannot deliver', async () => {
  const settle = async () => { for (let i = 0; i < 6; i += 1) await flushRequests() }
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.setEnabled(true)
    assert.equal(h.editor.enabled.value, true)
    assert.equal(h.editor.permissionPending.value, true)
    assert.match(h.editor.validationError.value, /Finish allowing/, 'saving waits for the prompt')
    await settle()
    assert.deepEqual(h.calls.map(call => call[0]), ['permission', 'consent'])
    assert.equal(h.settings.value.deliveryOptIn, true)
    assert.equal(h.editor.permissionPending.value, false)
    h.editor.setEnabled(false)
    h.editor.setEnabled(true)
    await settle()
    assert.equal(h.calls.length, 2, 'already delivering: no second prompt')
  } finally { h.close() }

  // Permission already granted, account delivery off: no prompt to stand in for consent, so nothing is written;
  // the "Allow notifications" card stays the explicit way (review r20261127090927-drl F1).
  const granted = habitReminderHarness({ permission: 'granted' })
  try {
    await granted.editor.load(null)
    granted.editor.setEnabled(true)
    await settle()
    assert.deepEqual(granted.calls, [])
    assert.equal(granted.settings.value.deliveryOptIn, false)
    assert.equal(granted.editor.permissionPending.value, false)
  } finally { granted.close() }

  // Switched off while setup is still running: the device may register, but the account write is skipped.
  const cancelled = habitReminderHarness()
  try {
    await cancelled.editor.load(null)
    const registration = cancelled.deferPermission()
    cancelled.editor.setEnabled(true)
    await settle()
    cancelled.editor.setEnabled(false)
    registration.resolve(undefined)
    await settle()
    assert.deepEqual(cancelled.calls.map(call => call[0]), ['permission'])
    assert.equal(cancelled.settings.value.deliveryOptIn, false)
    assert.equal(cancelled.editor.permissionPending.value, false)
    assert.equal(cancelled.editor.dirty.value, false, 'the draft ends unchanged')
  } finally { cancelled.close() }

  // The account opted in on another device, but this one never allowed notifications.
  const other = habitReminderHarness()
  try {
    other.settings.value.deliveryOptIn = true
    await other.editor.load(null)
    other.editor.setEnabled(true)
    await settle()
    assert.deepEqual(other.calls.map(call => call[0]), ['permission', 'consent'])
  } finally { other.close() }

  // Denied: the reminder stays on and the habit can still be saved.
  const denied = habitReminderHarness()
  try {
    denied.deny()
    await denied.editor.load(null)
    denied.editor.setEnabled(true)
    await settle()
    assert.equal(denied.editor.enabled.value, true)
    assert.match(denied.editor.permissionMessage.value, /still save/)
    assert.equal(denied.editor.validationError.value, null)
  } finally { denied.close() }

  for (const options of [{ native: false }, { pushConfigured: false }]) {
    const quiet = habitReminderHarness(options)
    try {
      await quiet.editor.load(null)
      quiet.editor.setEnabled(true)
      await settle()
      assert.deepEqual(quiet.calls, [], JSON.stringify(options))
      assert.equal(quiet.editor.permissionMessage.value, null)
    } finally { quiet.close() }
  }
})

test('habit reminder summaries follow week-start settings without remapping saved weekday identities', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.enabled.value = true
    h.editor.daysOfWeek.value = [0, 1, 3]
    assert.match(h.editor.summary.value, /Sun, Mon, Wed/)
    h.weekStartsOn.value = 1
    assert.match(h.editor.summary.value, /Mon, Wed, Sun/)
    assert.deepEqual(h.editor.daysOfWeek.value, [0, 1, 3])
    await h.editor.save('habit', async () => ({ id: 'habit' }))
    assert.deepEqual(h.calls.find(call => call[0] === 'create')[1].daysOfWeek, [0, 1, 3])
  } finally { h.close() }
})

test('web habit reminders configure schedules without requesting permission or changing delivery consent', async () => {
  for (const deliveryOptIn of [false, true]) {
    const h = habitReminderHarness({ native: false })
    try {
      h.settings.value.deliveryOptIn = deliveryOptIn
      await h.editor.load(null)
      h.editor.enabled.value = true
      await h.editor.allowNotifications()
      assert.deepEqual(h.calls, [])
      assert.equal(h.settings.value.deliveryOptIn, deliveryOptIn)
      assert.equal(h.editor.permissionPending.value, false)
      assert.equal(h.editor.permissionMessage.value, null)
      await h.editor.save('habit', async () => ({ id: 'habit' }))
      assert.deepEqual(h.calls.map(call => call[0]), ['create'])
      assert.equal(h.settings.value.deliveryOptIn, deliveryOptIn)
    } finally { h.close() }
  }
})

test('native notification enablement keeps confirmation separate from pending permission', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    await h.editor.allowNotifications()
    assert.deepEqual(h.calls.map(call => call[0]), ['permission', 'consent'])
    assert.equal(h.editor.deliveryOptIn.value, true)
    assert.equal(h.editor.permissionPending.value, false)
    assert.equal(h.editor.permissionMessage.value, 'Notifications allowed for this account.')
  } finally { h.close() }
})

test('habit saved before a failed reminder is not recreated or updated on an unchanged retry', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.enabled.value = true
    h.failSave(new Error('offline'))
    let writes = 0
    const persist = async () => { writes++; return { id: 'habit' } }
    await assert.rejects(h.editor.save('habit', persist))
    assert.equal(h.editor.savedHabit.value.id, 'habit')
    assert.equal(h.editor.dirty.value, true)
    assert.match(h.editor.error.value, /habit is saved/)
    h.failSave(null)
    await h.editor.save('habit', persist)
    assert.equal(writes, 1)
    assert.equal(h.editor.dirty.value, false)
    await h.editor.save('edited habit', async (previous: any) => {
      assert.equal(previous.id, 'habit'); writes++; return previous
    })
    assert.equal(writes, 2)
  } finally { h.close() }
})

test('a lost create response is reconciled before retry, including switching the draft off', async () => {
  for (const turnOff of [false, true]) {
    const h = habitReminderHarness()
    try {
      await h.editor.load(null)
      h.editor.enabled.value = true
      h.commitBeforeFailure()
      h.failSave(new Error('connection lost after commit'))
      let habitWrites = 0
      const persist = async () => { habitWrites++; return { id: 'habit' } }
      await assert.rejects(h.editor.save('habit', persist))
      if (turnOff) h.editor.enabled.value = false
      h.failSave(null)
      await h.editor.save('habit', persist)
      assert.equal(habitWrites, 1)
      assert.equal(h.calls.filter(call => call[0] === 'create').length, 1)
      assert.equal(h.calls.filter(call => call[0] === 'update').length, turnOff ? 1 : 0)
      assert.equal(h.editor.dirty.value, false)
    } finally { h.close() }
  }
})

test('habit reminder modes retain weekdays, round-trip edits and participate in lost-create recovery', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.enabled.value = true
    h.editor.daysOfWeek.value = [1, 3]
    h.editor.habitReminderMode.value = 'when_due'
    assert.match(h.editor.summary.value, /Only when due/)
    assert.match(h.editor.summary.value, /Mon, Wed/)
    h.editor.daysOfWeek.value = []
    assert.equal(h.editor.daysError.value, 'Choose at least one reminder day.')
    h.editor.daysOfWeek.value = [1, 3]
    h.editor.habitReminderMode.value = 'selected_days'
    assert.deepEqual(h.editor.daysOfWeek.value, [1, 3])
    assert.match(h.editor.summary.value, /Mon, Wed/)
    h.editor.habitReminderMode.value = 'when_due'
    h.commitBeforeFailure()
    h.failSave(new Error('lost create response'))
    let saves = 0
    const persist = async () => { saves++; return { id: 'habit' } }
    await assert.rejects(h.editor.save('habit', persist))
    assert.equal(h.rows.value[0].habitReminderMode, 'when_due')
    h.failSave(null)
    await h.editor.save('habit', persist)
    assert.equal(saves, 1)
    assert.equal(h.calls.filter(call => call[0] === 'create').length, 1)
    assert.equal(h.editor.dirty.value, false)
    await h.editor.load('habit')
    assert.equal(h.editor.habitReminderMode.value, 'when_due')
    h.editor.habitReminderMode.value = 'selected_days'
    assert.equal(h.editor.dirty.value, true)
    await h.editor.save('habit', persist)
    const update = h.calls.find(call => call[0] === 'update')
    assert.equal(update[2].habitReminderMode, 'selected_days')
    assert.deepEqual(update[2].daysOfWeek, [1, 3])
  } finally { h.close() }
})

test('lost-create recovery rejects a reminder whose mode changed elsewhere', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.enabled.value = true
    h.editor.habitReminderMode.value = 'when_due'
    h.commitBeforeFailure()
    h.failSave(new Error('lost create response'))
    const persist = async () => ({ id: 'habit' })
    await assert.rejects(h.editor.save('habit', persist))
    h.rows.value[0].habitReminderMode = 'selected_days'
    h.failSave(null)
    await assert.rejects(h.editor.save('habit', persist), /changed elsewhere/)
    assert.equal(h.editor.conflict.value, true)
    assert.equal(h.editor.habitReminderMode.value, 'when_due')
    assert.equal(h.calls.filter(call => call[0] === 'update').length, 0)
  } finally { h.close() }
})

test('habit reminder loading uses only confirmed cache and quietly refreshes untouched drafts', async () => {
  const h = habitReminderHarness()
  try {
    const first = h.deferLoad()
    const cold = h.editor.load('habit')
    assert.equal(h.editor.loading.value, true)
    assert.equal(h.editor.ready.value, false)
    first.resolve([])
    await cold
    h.editor.reset()
    const second = h.deferLoad()
    const warm = h.editor.load('habit')
    assert.equal(h.editor.ready.value, true, 'confirmed empty cache is not an unknown default')
    assert.equal(h.editor.loading.value, false)
    assert.equal(h.editor.enabled.value, false)
    second.resolve([{ id: 'schedule', kind: 'habit', habitId: 'habit', enabled: true,
      time: '19:00', daysOfWeek: [1], revision: 3 }])
    await warm
    assert.equal(h.editor.enabled.value, true)
    assert.equal(h.editor.time.value, '19:00')
    assert.equal(h.editor.dirty.value, false)
  } finally { h.close() }
})

test('quiet reminder refresh preserves edits and requires explicit reload for a remote conflict', async () => {
  for (const changedElsewhere of [false, true]) {
    const h = habitReminderHarness()
    try {
      const original = { id: 'schedule', kind: 'habit', habitId: 'habit', enabled: true,
        time: '20:30', daysOfWeek: [1], revision: 3 }
      h.rows.value = [original]
      h.primeCache()
      const pending = h.deferLoad()
      const loading = h.editor.load('habit')
      assert.equal(h.editor.time.value, '20:30')
      assert.equal(h.editor.loading.value, false)
      h.editor.time.value = '18:00'
      pending.resolve([{ ...original, revision: changedElsewhere ? 4 : 3, time: changedElsewhere ? '17:00' : '20:30' }])
      await loading
      assert.equal(h.editor.time.value, '18:00')
      assert.equal(h.editor.dirty.value, true)
      assert.equal(h.editor.conflict.value, changedElsewhere)
      if (changedElsewhere) {
        await assert.rejects(h.editor.save('habit', async () => { throw new Error('must not persist') }), /Reload/)
        await h.editor.reload()
        assert.equal(h.editor.time.value, '17:00')
        assert.equal(h.editor.conflict.value, false)
      } else {
        await h.editor.save('habit', async () => ({ id: 'habit' }))
        assert.equal(h.calls.find(call => call[0] === 'update')[3], 3)
      }
    } finally { h.close() }
  }
})

test('cached reminder refresh failures and late results do not undo a save or account reset', async () => {
  for (const outcome of ['failure', 'save', 'close', 'account'] as const) {
    const h = habitReminderHarness()
    try {
      const original = { id: 'schedule', kind: 'habit', habitId: 'habit', enabled: true,
        time: '20:30', daysOfWeek: [1], revision: 3 }
      h.rows.value = [original]
      h.primeCache()
      const pending = h.deferLoad()
      const loading = h.editor.load('habit')
      h.editor.time.value = '18:00'
      if (outcome === 'save') await h.editor.save('habit', async () => ({ id: 'habit' }))
      if (outcome === 'close') h.open.value = false
      if (outcome === 'account') h.user.value = { id: 'b' }
      if (outcome === 'failure') pending.reject(new Error('offline'))
      else pending.resolve([original])
      await loading
      assert.equal(h.editor.loading.value, false)
      if (outcome === 'close' || outcome === 'account') {
        assert.equal(h.editor.ready.value, false)
        assert.equal(h.editor.enabled.value, false)
      } else {
        assert.equal(h.editor.ready.value, true)
        assert.equal(h.editor.time.value, '18:00')
        assert.equal(h.editor.conflict.value, false)
        assert.equal(h.editor.error.value, null)
        assert.equal(h.editor.dirty.value, outcome !== 'save')
      }
    } finally { h.close() }
  }
})

test('reminder conflicts preserve the editor revision and draft until an explicit reload', async () => {
  const h = habitReminderHarness()
  try {
    h.rows.value = [{ id: 'schedule', kind: 'habit', habitId: 'habit', enabled: true, time: '20:30', daysOfWeek: [1], revision: 3 }]
    await h.editor.load('habit')
    h.editor.time.value = '19:00'
    h.rows.value[0].revision = 4
    h.failSave({ statusCode: 409 })
    await assert.rejects(h.editor.save('habit', async () => ({ id: 'habit' })))
    assert.equal(h.calls[0][3], 3)
    assert.equal(h.editor.time.value, '19:00')
    assert.equal(h.editor.conflict.value, true)
    h.failSave(null)
    await assert.rejects(h.editor.save('habit', async () => { throw new Error('must not persist') }))
    await h.editor.reload()
    assert.equal(h.editor.time.value, '20:30')
    assert.equal(h.editor.conflict.value, false)
  } finally { h.close() }
})

test('explicit account consent safely rebases its own revision without discarding the reminder draft', async () => {
  const h = habitReminderHarness()
  try {
    h.rows.value = [{ id: 'schedule', kind: 'habit', habitId: 'habit', enabled: true, time: '20:30', daysOfWeek: [1], revision: 3 }]
    await h.editor.load('habit')
    h.editor.time.value = '19:00'
    await h.editor.allowNotifications()
    assert.equal(h.editor.time.value, '19:00')
    assert.equal(h.editor.conflict.value, false)
    await h.editor.save('habit', async () => ({ id: 'habit' }))
    const update = h.calls.find(call => call[0] === 'update')
    assert.equal(update[3], 4)
    assert.equal(update[2].time, '19:00')
    assert.equal(h.settings.value.deliveryOptIn, true)
  } finally { h.close() }
})

test('failed or stale reminder loading never becomes Off or overwrites another editor/account', async () => {
  const h = habitReminderHarness()
  try {
    await h.editor.load(null)
    h.editor.enabled.value = true
    h.failLoad()
    await h.editor.reload()
    assert.equal(h.editor.ready.value, false)
    assert.equal(h.editor.enabled.value, true)
    assert.equal(h.editor.dirty.value, true)
    assert.match(h.editor.summary.value, /Unavailable/)
    const pending = h.deferLoad()
    const loading = h.editor.load('old')
    h.user.value = { id: 'b' }
    pending.resolve([{ kind: 'habit', habitId: 'old', enabled: true }])
    await loading
    assert.equal(h.editor.ready.value, false)
    assert.equal(h.editor.savedHabit.value, null)
    const closing = h.editor.load('old')
    h.open.value = false
    await closing
    assert.equal(h.editor.ready.value, false)
  } finally { h.close() }
})

test('closing or switching account during habit persistence cannot create a reminder', async () => {
  for (const closeEditor of [false, true]) {
    const h = habitReminderHarness()
    try {
      await h.editor.load(null)
      h.editor.enabled.value = true
      const pending = deferred()
      const saving = h.editor.save('habit', () => pending.promise)
      if (closeEditor) h.open.value = false
      else h.user.value = { id: 'b' }
      pending.resolve({ id: 'habit' })
      await assert.rejects(saving, /changed/)
      assert.equal(h.calls.length, 0)
      assert.equal(h.editor.savedHabit.value, null)
    } finally { h.close() }
  }
})

test('shared reminder cache fences late account responses and sends an explicit draft revision', async () => {
  const scope = effectScope(), user = ref<any>({ id: 'a' }), state = new Map(), requests: any[] = [], exports: any = {}
  const globals = {
    exports, require: () => ({ useAppApi: () => ({ fetchApi: (path: string, options: any) => {
      const pending = deferred(); requests.push({ path, options, pending }); return pending.promise
    } }), detectBrowserTimeZone: () => 'UTC' }),
    useSupabaseUser: () => user, useState: (key: string, initialize: any) => {
      if (!state.has(key)) state.set(key, ref(initialize())); return state.get(key)
    }, watch: (...args: any[]) => scope.run(() => (watch as any)(...args))
  }
  new Function(...Object.keys(globals), transpile(readFileSync(resolve(process.cwd(), 'app/composables/useReminders.ts'), 'utf8')))(...Object.values(globals))
  const reminders = scope.run(() => exports.useReminders())
  try {
    assert.equal(reminders.getCachedSchedules(), null)
    const settingsOnly = reminders.fetchSettings()
    requests.at(-1).pending.resolve({ settings: { timezone: 'UTC' } })
    await settingsOnly
    assert.equal(reminders.getCachedSchedules(), null, 'settings alone do not confirm empty schedules')
    const fetch = reminders.fetchSchedules()
    user.value = { id: 'b' }
    requests.at(-1).pending.resolve({ settings: { timezone: 'UTC' }, schedules: [{ id: 'a-private' }] })
    await assert.rejects(fetch, /account changed/)
    assert.deepEqual(reminders.schedules.value, [])
    reminders.schedules.value = [{ id: 'b', revision: 7 }]
    const update = reminders.updateSchedule('b', { time: '19:00' }, 4)
    assert.equal(requests.at(-1).options.body.expectedRevision, 4)
    requests.at(-1).pending.resolve({ schedule: { id: 'b', revision: 5 } })
    await update
    assert.equal(reminders.schedules.value[0].revision, 5)
    assert.equal(reminders.getCachedSchedules(), null, 'one mutation does not establish a complete cache')
    const confirmed = reminders.fetchSchedules()
    requests.at(-1).pending.resolve({ settings: { timezone: 'UTC', deliveryOptIn: false }, schedules: [{ id: 'b', revision: 5 }] })
    await confirmed
    assert.deepEqual(reminders.getCachedSchedules(), [{ id: 'b', revision: 5 }])

    for (const mutation of ['edit', 'delete', 'consent'] as const) {
      const oldSchedules = reminders.schedules.value.map((row: any) => ({ ...row }))
      const oldSettings = { ...reminders.settings.value }
      const refresh = reminders.fetchSchedules()
      const late = requests.at(-1)
      const write = mutation === 'edit' ? reminders.updateSchedule('b', { time: '18:00' }, 5)
        : mutation === 'delete' ? reminders.deleteSchedule('b') : reminders.updateSettings({ deliveryOptIn: true })
      requests.at(-1).pending.resolve(mutation === 'edit' ? { schedule: { id: 'b', time: '18:00', revision: 6 } }
        : mutation === 'consent' ? { settings: { timezone: 'UTC', deliveryOptIn: true } } : {})
      await write
      late.pending.resolve({ settings: oldSettings, schedules: oldSchedules })
      const rows = await refresh
      if (mutation === 'edit') assert.equal(rows[0].revision, 6)
      else assert.deepEqual(rows, [])
      if (mutation === 'consent') assert.equal(reminders.settings.value.deliveryOptIn, true)
    }
    assert.deepEqual(reminders.getCachedSchedules(), [], 'confirmed absence survives a delete')
    user.value = { id: 'c' }
    assert.equal(reminders.getCachedSchedules(), null, 'another account never sees the previous cache')
  } finally { scope.stop() }
})

test('web/mobile creation and edit save paths retain a successful habit across reminder failure and retry', async () => {
  for (const [mobile, editing, measured] of [[false, false, false], [false, true, false], [true, false, false], [true, true, false], [true, true, true]]) {
    const h = habitReminderHarness(), scope = effectScope()
    try {
      const original = { id: 'saved', title: 'Existing habit', startDate: '2026-01-01', missedEntryMode: 'not-done',
        currentConfig: measured
          ? { trackingMode: 'measured', direction: 'at-least', measured: { category: 'time', timeFormat: 'minutes',
              goalValue: 30, goalUnit: 'min', unit: 'min', cadenceInterval: 1, cadenceUnit: 'day' } }
          : { trackingMode: 'boolean', direction: 'at-least', boolean: { count: 1, oncePerDay: true, interval: 1, unit: 'day' } } }
      if (editing) h.rows.value = [{ id: 'schedule', habitId: 'saved', kind: 'habit', enabled: false, time: '19:00', daysOfWeek: [1, 3], revision: 7 }]
      const addHabit = { isOpen: h.open, mode: ref(editing ? 'edit' : 'create'), targetHabit: ref(editing ? original : null), hasEntries: ref(mobile && editing),
        requestRevision: ref(1), suspended: ref(false), resuming: ref(false), close: () => { h.open.value = false }, suspendForManagement: async () => {} }
      const records = ref<any[]>(editing ? [original] : [])
      let writes = 0, appliedScope: string | undefined, runtime: any, mounted!: () => void
      const api = { items: records, createFromModal: async (input: any) => {
        writes++; const saved = { ...input, id: 'saved', currentConfig: null }; records.value.push(saved); return saved
      }, updateHabitFromModal: async (_id: string, _input: any, options: any) => { writes++; appliedScope = options.applyScope; return options.original } }
      const globals = {
        exports: {}, require: (name: string) => {
          if (name === 'vue') return { ...vue, onMounted: (fn: any) => { mounted = fn } }
          if (name === 'zod') return { z }
          if (name.includes('/habits')) return habitDomain
          return { useToast: () => ({ add() {} }), useTodayKeyState: () => ref('2026-09-13') }
        }, ref, computed, watch, nextTick, onMounted: (fn: any) => { mounted = fn }, defineEmits: () => () => {},
        testExpose: (value: any) => { runtime = value },
        useAddHabit: () => addHabit, useHabitReminderEditor: () => h.editor,
        useHabitEntries: () => ({ map: ref({}), fetchEntries: async () => {} }),
        useUserPreferences: () => ({ weekStartsOn: ref(0) }),
        useBillingPaywall: () => ({ handleMutationError: () => null }),
        useHabitsApi: () => api, useHabitsManager: () => ({ addHabit: api.createFromModal, updateHabit: api.updateHabitFromModal, close() {} }),
        useTodayKeyState: () => ref('2026-09-13'), useToast: () => ({ add() {} }),
        useMobileHabitDetailRequest: () => ({ open() {} }), useRoute: () => ({ path: '/app/habits' }),
        useMobileShellRuntime: () => ({ useMobileShell: ref(mobile) }),
        useMobileFloatingContent: () => ({ content: ref({}) }), useMobileOverlayBack: () => {},
        requestAnimationFrame: (fn: any) => fn()
      }
      const file = mobile ? 'app/components/mobile/habits/MobileHabitCreateFlow.vue' : 'app/components/habits/AddHabitModal.vue'
      const source = parseSfc(readFileSync(resolve(process.cwd(), file), 'utf8')).descriptor.scriptSetup!.content
        + `\ntestExpose({ save: ${mobile ? 'saveHabit' : 'handleSave'}, title, reminderEditor${mobile
          ? ', scopeSelectorVisible, applyScope, booleanInterval, goalValue, cadenceInterval, trackingMode, missedEntryMode, startDate' : ''} });`
      scope.run(() => new Function(...Object.keys(globals), transpile(source))(...Object.values(globals)))
      if (mounted) mounted()
      await flushRequests()
      if (editing) {
        assert.equal(runtime.reminderEditor.time.value, '19:00')
        assert.deepEqual(runtime.reminderEditor.daysOfWeek.value, [1, 3])
      }
      runtime.title.value = 'Test habit'
      if (mobile) {
        assert.equal(runtime.scopeSelectorVisible.value, false, 'opening or renaming a habit does not ask about goal scope')
        runtime.missedEntryMode.value = 'neutral'
        runtime.startDate.value = '2026-01-02'
        assert.equal(runtime.scopeSelectorVisible.value, false, 'blank-day policy and dates are not goal changes')
        if (editing) {
          const cadence = measured ? runtime.cadenceInterval : runtime.booleanInterval
          cadence.value = 2
          assert.equal(runtime.scopeSelectorVisible.value, true, 'cadence changes require a scope choice with history')
          runtime.applyScope.value = 'history'
          cadence.value = 1
          assert.equal(runtime.scopeSelectorVisible.value, false)
          assert.equal(runtime.applyScope.value, 'future', 'reverting the goal clears a stale history choice')
          runtime.trackingMode.value = measured ? 'boolean' : 'measured'
          assert.equal(runtime.scopeSelectorVisible.value, true, 'tracking-mode changes also require scope')
          runtime.trackingMode.value = measured ? 'measured' : 'boolean'
          assert.equal(runtime.scopeSelectorVisible.value, false)
          addHabit.hasEntries.value = false
          cadence.value = 2
          assert.equal(runtime.scopeSelectorVisible.value, false, 'without history there is no scope decision')
          cadence.value = 1
          addHabit.hasEntries.value = true
          if (measured) {
            runtime.goalValue.value = 31
            assert.equal(runtime.scopeSelectorVisible.value, true)
          }
          // For the unchanged boolean goal, even a stale/programmatic history
          // draft must be ignored by the save boundary.
          runtime.applyScope.value = 'history'
        }
      }
      runtime.reminderEditor.enabled.value = true
      if (mobile && !measured) assert.equal(runtime.scopeSelectorVisible.value, false, 'reminder edits do not change goal scope')
      h.failSave(new Error('offline'))
      await runtime.save()
      assert.equal(writes, 1, `${file}: first habit saved`)
      if (mobile && editing) assert.equal(appliedScope, measured ? 'history' : 'future')
      assert.equal(h.open.value, true, `${file}: draft remains open`)
      assert.equal(h.editor.savedHabit.value.id, 'saved')
      h.failSave(null)
      await runtime.save()
      assert.equal(writes, 1, `${file}: retry reminder only`)
      assert.equal(h.open.value, false, `${file}: closes after complete save`)
      assert.equal(records.value.length, 1)
    } finally { scope.stop(); h.close() }
  }
})

async function nativeHarness(platform = 'android') {
  const source = readFileSync(resolve(process.cwd(), 'app/plugins/capacitor-native.client.ts'), 'utf8')
    .replace('  native.attachSafeAreaClass()', '  testExpose({ openReminderDestination, setupPushNotificationListeners });\n  native.attachSafeAreaClass()')
  const user = ref<any>({ id: 'a' }), scope = effectScope(), state = new Map<string, any>()
  const sessions: ReturnType<typeof deferred>[] = [], requests: Array<ReturnType<typeof deferred> & { path: string }> = [], routes: any[] = []
  const exports: any = {}
  const pushListeners = new Map<string, (event: any) => void>()
  const localListeners = new Map<string, (event: any) => void>()
  const notifications: any[] = [], channels: any[] = [], toasts: any[] = []
  let runtime: any, epoch = 0
  const globals = {
    exports, require: (name: string) => {
      if (name === '@capacitor/app') return { App: { addListener: async () => ({ remove: async () => {} }) } }
      if (name === '@capacitor/core') return { Capacitor: { getPlatform: () => platform } }
      if (name.includes('nativeFirebaseMessaging')) return { FirebaseMessaging: {
        addListener: async (name: string, fn: any) => { pushListeners.set(name, fn); return { remove: async () => {} } }
      } }
      if (name === '@capacitor/local-notifications') return { LocalNotifications: {
        createChannel: async (channel: any) => { channels.push(channel) },
        schedule: async (request: any) => { notifications.push(...request.notifications) },
        addListener: async (name: string, fn: any) => { localListeners.set(name, fn); return { remove: async () => {} } }
      } }
      if (name.includes('accountDeletionClient')) return {
        AccountClientOperationInvalidatedError: class extends Error {}, currentAccountClientEpoch: () => epoch
      }
      if (name.includes('reminders')) return reminderDomain
      return { todayKey: () => '2026-09-13' }
    },
    testExpose: (value: any) => { runtime = value }, defineNuxtPlugin: (fn: any) => fn,
    isCapacitorNativeRuntime: () => true,
    useNativeCapabilities: () => ({ attachSafeAreaClass() {}, applyTextScale() {}, configureStatusBar: async () => {},
      setupKeyboard: async () => [], registerPushIfAlreadyPermitted: async () => {} }),
    useColorMode: () => ref('light'), useRouter: () => ({ currentRoute: ref({ path: '/app', query: {} }),
      push: async (target: any) => { routes.push(target) } }),
    useSupabaseClient: () => ({ auth: { getSession: () => {
      const pending = deferred(); sessions.push(pending); return pending.promise
    } } }),
    useToast: () => ({ add(value: any) { toasts.push(value) } }), useAppApi: () => ({ fetchApi: (path: string) => {
      const pending = { ...deferred(), path }; requests.push(pending); return pending.promise
    } }),
    useHomeData: () => ({ refresh: async () => {} }), useUserPreferences: () => ({}), useTodayKeyState: () => ref('2026-09-13'),
    useAppleSignIn: () => ({ checkNativeCredential: async () => {} }), getCapacitorNativePlatform: () => 'android',
    useLaunchSplashHolds: () => ref(0), releaseLaunchSplash: () => {},
    useSupabaseUser: () => user,
    useState: (key: string, initialize: () => any) => {
      if (!state.has(key)) state.set(key, ref(initialize()))
      return state.get(key)
    },
    watch: (...args: any[]) => scope.run(() => (watch as any)(...args)), window: { addEventListener() {} }
  }
  new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
  await exports.default({ hook() {} })
  const payload = reminderDomain.reminderNotificationDataSchema.parse({ destination: 'home', date: '2026-09-13',
    recordId: '', occurrenceId: crypto.randomUUID(), kind: 'checkin', sourceKind: '', routeVersion: 2 })
  return { runtime, payload, user, sessions, requests, routes, state, pushListeners, localListeners, notifications, channels, toasts, invalidate: () => { epoch += 1 }, close: () => scope.stop() }
}

test('foreground pushes use Android system notifications and iOS native presentation, never toasts', async () => {
  for (const platform of ['android', 'ios']) {
    const h = await nativeHarness(platform)
    try {
      await h.runtime.setupPushNotificationListeners()
      const receive = h.pushListeners.get('notificationReceived')!
      const event = { notification: { title: 'Habit reminder', body: 'A reminder you set is ready.', data: h.payload } }
      receive(event)
      receive(event)
      await flushRequests()
      assert.equal(h.toasts.length, 0)
      assert.equal(h.notifications.length, platform === 'android' ? 1 : 0)
      if (platform === 'android') {
        assert.equal(h.channels[0].importance, 4)
        assert.deepEqual(h.notifications[0].extra, h.payload)
        assert.equal(h.notifications[0].title, event.notification.title)
        assert.ok(h.notifications[0].id > 0 && h.notifications[0].id <= 0x7fffffff)
        h.localListeners.get('localNotificationActionPerformed')!({notification:h.notifications[0]})
        h.sessions[0]!.resolve({data:{session:{user:{id:'a'}}}})
        await flushRequests()
        h.requests.find(request => request.path.endsWith('/observe') && request !== h.requests[0])!.resolve({ok:true})
        await flushRequests()
        h.requests[2]!.resolve({target:{path:'/app'},unavailable:false})
        await flushRequests()
        assert.deepEqual(h.routes,[{path:'/app'}])
      }
      receive({ notification: { title: 'Invalid', data: {} } })
      assert.equal(h.notifications.length, platform === 'android' ? 1 : 0)
    } finally { h.close() }
  }
})

test('native repeated taps await durable open observation before resolving and navigating', async () => {
  const h = await nativeHarness()
  try {
    const first = h.runtime.openReminderDestination(h.payload), second = h.runtime.openReminderDestination(h.payload)
    assert.equal(first, second)
    h.sessions[0]!.resolve({ data: { session: { user: { id: 'a' } } } })
    await flushRequests()
    assert.equal(h.requests.length, 1)
    assert.match(h.requests[0]!.path, /observe$/)
    assert.equal(h.routes.length, 0)
    assert.equal(h.state.get('native.reported-opened-reminder-occurrences').value.size, 0)
    h.requests[0]!.resolve({ ok: true })
    await flushRequests()
    assert.equal(h.state.get('native.reported-opened-reminder-occurrences').value.size, 1)
    assert.equal(h.state.get('native.opened-reminder-occurrences').value.size, 0)
    h.requests[1]!.resolve({ target: { path: '/app' }, unavailable: false })
    await Promise.all([first, second])
    assert.deepEqual(h.routes, [{ path: '/app' }])
    assert.equal(h.state.get('native.opened-reminder-occurrences').value.size, 1)
    const replay = h.runtime.openReminderDestination(h.payload)
    h.sessions[1]!.resolve({ data: { session: { user: { id: 'a' } } } })
    await replay
    assert.equal(h.requests.length, 2)
    assert.equal(h.routes.length, 1)
  } finally { h.close() }
})

test('native account changes during session lookup and resolver response cannot navigate', async () => {
  const h = await nativeHarness()
  try {
    const staleSession = h.runtime.openReminderDestination(h.payload)
    h.user.value = { id: 'b' }
    h.sessions[0]!.resolve({ data: { session: null } })
    await staleSession
    assert.equal(h.requests.length, 0)
    assert.equal(h.routes.length, 0)
    const staleResolver = h.runtime.openReminderDestination(h.payload)
    h.sessions[1]!.resolve({ data: { session: { user: { id: 'b' } } } })
    await flushRequests()
    h.requests[0]!.resolve({ ok: true })
    await flushRequests()
    h.invalidate()
    h.requests[1]!.resolve({ target: { path: '/app/story' }, unavailable: false })
    await staleResolver
    assert.equal(h.routes.length, 0)
  } finally { h.close() }
})

test('foreground reporting records Today transitions and native resume without counting auth refresh', async () => {
  const source = readFileSync(resolve(process.cwd(), 'app/plugins/retention-activity.client.ts'), 'utf8')
  const scope = effectScope(), user = ref<any>({ id: 'a' }), route = ref({ path: '/app/story' })
  const requests: any[] = [], exports: any = {}
  let clock = 1_000_000, navigate!: () => void, mounted!: () => Promise<void>, nativeState!: (event: { isActive: boolean }) => void
  let cleanup!: () => void, removed = false
  const globals = {
    exports, require: () => ({ App: { addListener: async (_name: string, callback: typeof nativeState) => {
      nativeState = callback
      return { remove: async () => { removed = true } }
    } } }), defineNuxtPlugin: (fn: any) => fn,
    useAppApi: () => ({ fetchApi: async (_path: string, options: any) => { requests.push(options.body) } }),
    useSupabaseUser: () => user,
    useRouter: () => ({ currentRoute: route, afterEach: (callback: () => void) => { navigate = callback; return () => {} } }),
    watch: (...args: any[]) => scope.run(() => (watch as any)(...args)),
    isCapacitorNativeRuntime: () => true, isOAuthPopupWindow: () => false, detectBrowserTimeZone: () => 'Asia/Kolkata', Date: { now: () => clock },
    document: { visibilityState: 'visible', addEventListener() {}, removeEventListener() {} },
    window: { addEventListener: (_name: string, callback: () => void) => { cleanup = callback } }
  }
  try {
    new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
    exports.default({ hook: (_name: string, callback: () => Promise<void>) => { mounted = callback } })
    await mounted()
    assert.deepEqual(requests, [{ surface: 'other', nativeForeground: true, timezone: 'Asia/Kolkata' }])
    user.value = { id: 'a', refreshed: true }
    await nextTick()
    assert.equal(requests.length, 1)
    route.value = { path: '/app' }
    navigate()
    navigate()
    assert.deepEqual(requests, [{ surface: 'other', nativeForeground: true, timezone: 'Asia/Kolkata' }, { surface: 'today', nativeForeground: true, timezone: 'Asia/Kolkata' }])
    nativeState({ isActive: false })
    clock += 6 * 60_000
    navigate()
    assert.equal(requests.length, 2)
    nativeState({ isActive: true })
    assert.equal(requests.length, 3)
    nativeState({ isActive: false })
    clock += 30_000
    nativeState({ isActive: true })
    assert.equal(requests.length, 4, 'real foreground must not be hidden by the route-report throttle')
    cleanup()
    assert.equal(removed, true)
  } finally { scope.stop() }
})

function analyticsAcquisitionHarness() {
  const source = readFileSync(resolve(process.cwd(), 'app/composables/useAnalyticsAcquisition.ts'), 'utf8')
  const storage = new Map<string, string>()
  const config = { public: { analytics: {
    sources: 'newsletter', media: 'email', campaigns: 'launch',
    referrerMap: JSON.stringify({ 'search.example': 'newsletter' })
  } } }
  const location = { search: '?utm_source=PRIVATE&utm_medium=email&utm_campaign=launch&utm_term=PRIVATE&utm_content=PRIVATE', origin: 'https://app.example.test' }
  const document = { referrer: '' }
  const exports: any = {}
  const globals = {
    exports, useRuntimeConfig: () => config, location, document,
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
      removeItem: (key: string) => storage.delete(key)
    }
  }
  new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
  return { acquisition: exports.useAnalyticsAcquisition(), storage, location, document }
}

test('acquisition keeps immutable configured first-touch codes and discards private browser values', () => {
  const h = analyticsAcquisitionHarness()
  const first = h.acquisition.captureFirstTouch()
  assert.deepEqual({ source: first.source, medium: first.medium, campaign: first.campaign }, {
    source: 'other', medium: 'email', campaign: 'launch'
  })
  assert.equal(JSON.stringify(first).includes('PRIVATE'), false)
  h.location.search = '?utm_source=newsletter'
  assert.equal(h.acquisition.captureFirstTouch().source, 'other')

  h.acquisition.clear()
  h.location.search = ''
  h.document.referrer = 'https://search.example/private?token=PRIVATE'
  assert.deepEqual(h.acquisition.captureFirstTouch().source, 'newsletter')
  assert.equal([...h.storage.values()].join('').includes('search.example'), false)

  h.storage.set('all-my-days:analytics-first-touch:v1', JSON.stringify({
    source: 'PRIVATE', medium: 'PRIVATE', campaign: 'PRIVATE', capturedAt: new Date().toISOString()
  }))
  assert.deepEqual(h.acquisition.read(), {
    source: 'other', medium: 'unknown', campaign: 'unknown', capturedAt: h.acquisition.read().capturedAt
  })
  h.storage.set('all-my-days:analytics-first-touch:v1', JSON.stringify({
    source: 'newsletter', medium: 'email', campaign: 'launch', capturedAt: '2999-01-01T00:00:00.000Z'
  }))
  assert.equal(h.acquisition.read(), null)
  assert.equal(h.storage.size, 0)
})

async function analyticsConsentHarness() {
  const source = readFileSync(resolve(process.cwd(), 'app/composables/useAnalyticsConsent.ts'), 'utf8')
  const state = new Map<string, any>()
  const session = ref<any>({
    user: { id: '11111111-1111-4111-8111-111111111111' },
    access_token: 'token-a'
  })
  const requests: Array<ReturnType<typeof deferred> & { path: string; options: any }> = []
  const controlCalls: Array<[string, string?]> = []
  const storage = new Map<string, string>([['all-my-days:analytics-consent:v1', JSON.stringify({
    state: 'allowed', decidedAt: '2026-09-13T00:00:00.000Z', consumed: false
  })]])
  let acquisitionClears = 0
  let storageWritesFail = false
  const exports: any = {}
  const globals = {
    exports,
    useState: (key: string, initialize: () => any) => {
      if (!state.has(key)) state.set(key, ref(initialize()))
      return state.get(key)
    },
    useRuntimeConfig: () => ({ public: { mobileApiOrigin: 'https://api.example.test' } }),
    useSupabaseSession: () => session,
    useNuxtApp: () => ({ $analyticsControl: {
      activate: async (id?: string) => { controlCalls.push(['activate', id]); return {} },
      suspend: () => controlCalls.push(['suspend'])
    } }),
    useAnalyticsAcquisition: () => ({ clear: () => { acquisitionClears += 1 }, read: () => ({ source: 'newsletter' }) }),
    isCapacitorNativeRuntime: () => false,
    $fetch: (path: string, options: any = {}) => {
      const request = { ...deferred(), path, options }
      requests.push(request)
      return request.promise
    },
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => {
        if (storageWritesFail) throw new Error('storage unavailable')
        storage.set(key, value)
      },
      removeItem: (key: string) => storage.delete(key)
    },
    computed,
    readonly: (value: unknown) => value
  }
  new Function(...Object.keys(globals), transpile(source))(...Object.values(globals))
  return {
    consent: exports.useAnalyticsConsent(), session, requests, controlCalls, storage,
    acquisitionClears: () => acquisitionClears,
    setStorageWritesFail: (value: boolean) => { storageWritesFail = value }
  }
}

test('analytics consent fences account switches and keeps a failed revocation off locally', async () => {
  const h = await analyticsConsentHarness()
  const accountA = '11111111-1111-4111-8111-111111111111'
  const accountB = '22222222-2222-4222-8222-222222222222'
  const staleA = h.consent.refreshAccount(accountA)
  h.session.value = { user: { id: accountB }, access_token: 'token-b' }
  const currentB = h.consent.refreshAccount(accountB)
  h.requests[0]!.resolve({ consent: { state: 'allowed', revision: 1, decidedAt: '', source: 'account' } })
  assert.equal(await staleA, false)
  assert.equal(h.controlCalls.some(call => call[0] === 'activate' && call[1] === accountA), false)
  h.requests[1]!.resolve({ consent: { state: 'allowed', revision: 1, decidedAt: '', source: 'account' } })
  await flushRequests()
  h.requests[2]!.resolve({ accepted: true })
  await currentB
  assert.equal(h.controlCalls.filter(call => call[0] === 'activate' && call[1] === accountB).length, 1)
  assert.equal(h.acquisitionClears(), 2)

  const denial = h.consent.setAccountConsent('denied')
  assert.equal(h.consent.state.value, 'denied')
  assert.equal(h.storage.get(`all-my-days:analytics-account-denied:v1:${accountB}`), '1')
  h.requests[3]!.reject(new Error('offline'))
  assert.equal(await denial, false)
  assert.equal(h.consent.denialPending.value, true)
  const activationsBeforeRefresh = h.controlCalls.filter(call => call[0] === 'activate').length
  // The next account read retries the queued denial before analytics can activate.
  const refresh = h.consent.refreshAccount(accountB)
  h.requests[4]!.resolve({ consent: { state: 'allowed', revision: 1, decidedAt: '', source: 'account' } })
  await flushRequests()
  assert.equal(h.consent.state.value, 'denied')
  h.requests[5]!.resolve({ consent: { state: 'denied', revision: 2, decidedAt: '', source: 'account' } })
  assert.equal(await refresh, true)
  assert.equal(h.controlCalls.filter(call => call[0] === 'activate').length, activationsBeforeRefresh)
  assert.equal(h.consent.error.value, null)
  assert.equal(h.storage.has(`all-my-days:analytics-account-denied:v1:${accountB}`), false)
  assert.equal(h.consent.denialPending.value, false)
  assert.equal(await h.consent.adoptAnonymousChoiceForSignup(), false)
})

test('an account refresh preserves same-device acquisition for adopted anonymous consent', async () => {
  const h = await analyticsConsentHarness()
  const account = '11111111-1111-4111-8111-111111111111'
  const refresh = h.consent.refreshAccount(account)
  h.requests[0]!.resolve({ consent: { state: 'allowed', revision: 1, decidedAt: '', source: 'anonymous' } })
  await flushRequests()
  assert.deepEqual(h.requests[1]!.options.body, { mode: 'session', acquisition: { source: 'newsletter' } })
  h.requests[1]!.resolve({ accepted: true })
  assert.equal(await refresh, true)
  assert.equal(h.acquisitionClears(), 1)
})

test('anonymous denial suspends immediately even when browser persistence fails', async () => {
  const h = await analyticsConsentHarness()
  await h.consent.initializeAnonymous()
  assert.equal(h.consent.state.value, 'allowed')
  h.setStorageWritesFail(true)
  assert.equal(await h.consent.setAnonymousConsent('denied'), false)
  assert.equal(h.consent.state.value, 'denied')
  assert.equal(h.controlCalls.at(-1)?.[0], 'suspend')
  const activationCount = h.controlCalls.filter(call => call[0] === 'activate').length
  assert.equal(await h.consent.setAnonymousConsent('allowed'), false)
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.controlCalls.filter(call => call[0] === 'activate').length, activationCount)
  assert.equal(h.controlCalls.at(-1)?.[0], 'suspend')
  h.consent.pauseForSessionResolution()
  assert.equal(h.consent.state.value, 'unknown')
  assert.equal(h.consent.loading.value, true)
})
