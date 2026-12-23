import assert from 'node:assert/strict'
import crypto from 'node:crypto'
import { EventEmitter } from 'node:events'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createRequire } from 'node:module'
import test from 'node:test'
import { createEnvelope, getEnvelopeEndpointWithUrlEncodedAuth, makeDsn, parseEnvelope, serializeEnvelope } from '@sentry/core'
import { createClient } from '@libsql/client'
import { drizzle } from 'drizzle-orm/libsql'
import { createEvent as createH3Event } from 'h3'
import { computed, ref } from 'vue'
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition'
import { runNativeD1Batch } from '../lib/database/d1Batch'
import * as schema from '../server/db/schema'
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client'
import { getAnalyticsConsent, isAnalyticsAllowed, updateAnalyticsConsent } from '../server/db/repositories/analyticsConsent'
import {
  initializeAnalyticsMeasurement,
  recordAnalyticsQualifyingAction,
  recordAnalyticsStoryThreshold,
  recordAnalyticsStoryView
} from '../server/db/repositories/analyticsMeasurement'
import { claimBillingAnalytics, enqueueBillingAnalytics } from '../server/db/repositories/billingAnalytics'
import { syncBillingRuntimeProjection } from '../server/db/repositories/billing'
import { deliverDueBillingAnalytics, enqueueDailyBillingUsage } from '../server/utils/billingAnalyticsDelivery'
import { recordRetentionActivity } from '../server/db/repositories/retentionActivity'
import { enforceBurstRateLimit, setBurstRateLimitTestBindings } from '../server/utils/burstRateLimit'
import {
  createStoryEventDraftMediaUploadSession,
  verifyMediaUploadToken
} from '../server/utils/mediaUploadSession'
import { createMediaAccessToken, MEDIA_ACCESS_WINDOW_MS, mediaCacheSeconds, verifyMediaAccessToken } from '../server/utils/mediaAccess'
import { accountTodayKey, earliestTodayKey, latestTodayKey } from '../server/utils/accountToday'
import { sanitizeAuthRedirect } from '../app/utils/authRouting'
import { createAnalyticsClientControl } from '../app/utils/analyticsClientControl'
import { useAnalytics } from '../app/composables/useAnalytics'
import { sanitizePostHogCapture } from '../lib/domain/analyticsTransport'
import sentryTunnelHandler from '../server/api/bridge/envelope.post'
import nativeCorsHandler from '../server/middleware/01.native-cors'
import apiErrorHandler from '../server/error'
import { disableCache, requireUserId } from '../server/utils/auth'
import { setSupabaseServerAuthForTesting } from './support/supabase-server'
import { deliverBillingAnalyticsEvent } from '../server/utils/analytics'
import { setRuntimeConfigForTesting } from './support/nuxt-imports'
import { fetchAppData, saveAppData, upsertDayEntry } from '../server/db/repositories/appData'
import { getHabit, listHabitEntries, listHabitEntriesBulk, updateHabit, updateHabitEntry, deleteHabitEntry, reorderHabits } from '../server/db/repositories/habits'
import { updatePhase, updateEvent, listMediaForEventDraft, attachEventDraftMediaToEvent, discardEventMediaDraft } from '../server/db/repositories/story'
import { createStoryIngestionDraft, getStoryIngestionDraft, patchStoryIngestionDraft } from '../server/db/repositories/storyIngestion'
import { getMediaRow, detachMediaFromDay, reorderMediaForDay } from '../server/db/repositories/media'
import { createMediaUploadReservation, completeMediaUploadReservation } from '../server/db/repositories/usage'
import landingVideo, { createLandingVideoHandler } from '../server/api/landing/video/[name].get'
import { LANDING_MEDIA_AVAILABLE } from '../lib/marketing/site'

const projectRoot = process.cwd()

function filesBelow(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const pathname = resolve(directory, entry.name)
    return entry.isDirectory() ? filesBelow(pathname) : [pathname]
  })
}

function event(input: { method?: string; url?: string; headers?: Record<string, string>; body?: Uint8Array | string } = {}) {
  const request = new EventEmitter() as any
  request.method = input.method ?? 'POST'
  request.url = input.url ?? '/test'
  request.headers = input.headers ?? {}
  const response = new EventEmitter() as any
  response.statusCode = 200
  const responseHeaders = new Map<string, unknown>()
  response.setHeader = (name: string, value: unknown) => responseHeaders.set(name.toLowerCase(), value)
  response.getHeader = (name: string) => responseHeaders.get(name.toLowerCase())
  response.removeHeader = (name: string) => responseHeaders.delete(name.toLowerCase())
  let responseBody = ''
  response.write = (chunk: unknown) => { responseBody += String(chunk ?? '') }
  response.end = (chunk?: unknown) => {
    responseBody += String(chunk ?? '')
    response.writableEnded = true
    response.finished = true
  }
  const h3Event = createH3Event(request, response)
  if (input.body !== undefined) (h3Event as any)._requestBody = input.body
  return { event: h3Event, response, headers: responseHeaders, body: () => responseBody }
}

async function analyticsDb() {
  const client = createClient({ url: ':memory:' })
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql)
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)')
  await client.execute(`CREATE VIRTUAL TABLE days_fts USING fts5(
    summary, journal_entry, content='days', content_rowid='rowid'
  )`)
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement)
  setDbClientForTesting(drizzle(client, { schema }) as any)
  const binding = {
    prepare(sql: string) {
      return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) }
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write')
      return results.map(result => ({ success: true, results: result.rows }))
    }
  }
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements))
  return {
    client,
    close() {
      setDbClientForTesting(null)
      setD1BatchExecutorForTesting(null)
      client.close()
    }
  }
}

test('analytics deferrals are capped, revision guarded, and never grant analytics permission', async () => {
  const db = await analyticsDb()
  const userId = 'deferred-user'
  try {
    await db.client.execute(`INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES (?,'active',0,'2026-10-06','2026-10-06')`, [userId])
    assert.equal((await getAnalyticsConsent(userId)).deferralCount, 0)
    for (let expectedRevision = 0; expectedRevision < 3; expectedRevision++) {
      const consent = await updateAnalyticsConsent({ userId, state: 'deferred', source: 'account', expectedRevision })
      assert.equal(consent.deferralCount, expectedRevision + 1)
      assert.equal(consent.state, expectedRevision === 2 ? 'denied' : 'unknown')
      assert.equal(Boolean(consent.decidedAt), expectedRevision === 2)
      assert.equal(await isAnalyticsAllowed(userId), false)
      // Replaying the same revision is harmless, never a second increment.
      await updateAnalyticsConsent({ userId, state: 'deferred', source: 'account', expectedRevision })
      assert.equal((await getAnalyticsConsent(userId)).deferralCount, expectedRevision + 1)
    }
    await assert.rejects(updateAnalyticsConsent({ userId, state: 'deferred', source: 'account', expectedRevision: 3 }), (error: any) => error.statusCode === 409)
    const allowed = await updateAnalyticsConsent({ userId, state: 'allowed', source: 'account', expectedRevision: 3 })
    assert.equal(allowed.state, 'allowed')
    assert.equal(await isAnalyticsAllowed(userId), true)
    await assert.rejects(updateAnalyticsConsent({ userId, state: 'deferred', source: 'account', expectedRevision: 4 }), (error: any) => error.statusCode === 409)
    assert.equal((await getAnalyticsConsent(userId)).state, 'allowed')
  } finally { db.close() }
})

test('analytics deferral migration preserves existing decisions and active-account guards', async () => {
  const client = createClient({ url: ':memory:' })
  try {
    await client.execute(expectedSchema.account_lifecycle!.createSql)
    await client.execute(`CREATE TABLE analytics_consent (
      user_id TEXT PRIMARY KEY NOT NULL,state TEXT NOT NULL CHECK(state IN ('allowed','denied')),
      revision INTEGER NOT NULL,decided_at TEXT NOT NULL,source TEXT NOT NULL,
      created_at TEXT NOT NULL,updated_at TEXT NOT NULL)`)
    await client.execute(`INSERT INTO analytics_consent VALUES
      ('a','allowed',5,'2026-10-01','account','2026-10-01','2026-10-01'),
      ('b','denied',2,'2026-10-02','anonymous','2026-10-01','2026-10-02')`)
    await client.executeMultiple(readFileSync('server/db/migrations/0045_analytics_consent_deferrals.sql', 'utf8'))
    assert.deepEqual((await client.execute('SELECT user_id,state,revision,decided_at,source,deferral_count FROM analytics_consent ORDER BY user_id')).rows, [
      { user_id: 'a', state: 'allowed', revision: 5, decided_at: '2026-10-01', source: 'account', deferral_count: 0 },
      { user_id: 'b', state: 'denied', revision: 2, decided_at: '2026-10-02', source: 'anonymous', deferral_count: 0 }
    ])
    await client.execute(`INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
      VALUES ('a','deleting',0,'2026-10-06','2026-10-06')`)
    await assert.rejects(client.execute(`UPDATE analytics_consent SET revision=6 WHERE user_id='a'`), /account_inactive/)
  } finally { client.close() }
})

test('route inventory is exhaustive and removed/dev-only surfaces stay closed', () => {
  const apiRoot = resolve(projectRoot, 'server/api')
  const routes = filesBelow(apiRoot).map(path => path.slice(apiRoot.length + 1).replaceAll('\\', '/')).sort()
  const families: Array<[string, RegExp]> = [
    ['account', /^account\//], ['analytics', /^analytics\//], ['app-data', /^app-data\//], ['auth', /^auth\//],
    ['billing-webhooks', /^billing\/webhooks\//], ['billing', /^billing\/(?!webhooks\/)/], ['bridge', /^bridge\//], ['day', /^day\//],
    ['dev', /^dev\//], ['habits', /^habits\//], ['home', /^home\//],
    ['internal-account', /^internal\/account-data\//], ['internal-billing', /^internal\/billing\//], ['internal-email', /^internal\/email\//], ['journal', /^journal\//], ['landing', /^landing\//],
    ['qr-media', /^media\/upload-session\/\[token\]\//], ['media', /^media\/(?!upload-session\/\[token\]\/)/], ['native', /^native\//],
    ['notifications', /^notifications\//], ['preferences', /^preferences\//], ['reminders', /^reminders\//],
    ['retention', /^retention\//], ['search', /^search\//],
    ['story-ingestions', /^story\/ingestions\//], ['story', /^story\/(?!ingestions\/)/]
  ]
  assert.equal(routes.length, 156)
  for (const route of routes) {
    assert.equal(families.filter(([, matcher]) => matcher.test(route)).length, 1, `unclassified or ambiguous route: ${route}`)
  }
  const serverRoutes = resolve(projectRoot, 'server/routes')
  // The two SEO documents render only the public marketing registry. All other non-API routes require review.
  assert.deepEqual(filesBelow(serverRoutes).map(path => path.slice(serverRoutes.length + 1)).sort(), [
    'llms.txt.ts', 'sitemap.xml.ts'
  ])
  const gatewayRoot = resolve(projectRoot, 'server/gateway-test')
  const gatewayHandlers = filesBelow(gatewayRoot).map(path => path.slice(gatewayRoot.length + 1)).sort()
  assert.deepEqual(gatewayHandlers, ['confirm.ts', 'offer.ts', 'start.ts'])
  for (const handler of gatewayHandlers) {
    const source = readFileSync(resolve(gatewayRoot, handler), 'utf8')
    assert.match(source, /assertTrustedPublicMutationOrigin\(event\)/)
    assert.match(source, /enforceBurstRateLimit\(event, 'public'\)/)
    assert.match(source, /readBoundedJsonBody\(event,/)
    assert.match(source, /requireGatewayTest\(/)
    assert.match(source, /setResponseHeader\(event, 'Cache-Control', 'no-store'\)/)
  }
  for (const removed of [
    'cached.get.ts', 'messages/index.get.ts', 'messages/index.post.ts',
    'redirects/index.get.ts', 'redirects/index.put.ts',
    'reviews/weekly/index.get.ts', 'reviews/weekly/summary.get.ts',
    'reviews/weekly/reflection.put.ts', 'reviews/weekly/history-seen.post.ts',
    'demo/start.post.ts', 'demo/session.get.ts', 'demo/exit.post.ts',
    // Clients could mark themselves converted; conversion comes only from verified billing events.
    'billing/offers/convert.post.ts',
    // Unflagged whole-account dump with no cooldown or rate limit; exports go through account/exports.
    'account/export.get.ts',
    // Retired Story plans: they wrote a table the account export leaves out (T0059).
    'story/bucket/index.post.ts', 'story/bucket/[id]/index.put.ts', 'story/bucket/[id]/index.delete.ts',
    'story/plans/index.post.ts', 'story/plans/[id]/index.put.ts', 'story/plans/[id]/index.delete.ts'
  ]) assert.equal(routes.includes(removed), false)
  assert.equal(existsSync(resolve(projectRoot, 'server/utils/demo.ts')), false)
  assert.equal(existsSync(resolve(projectRoot, 'server/middleware/redirects.ts')), false)
  for (const route of routes.filter(route => route.startsWith('dev/'))) {
    assert.match(readFileSync(resolve(apiRoot, route), 'utf8'), /assertDevApiRoute\(event\)/)
  }
  const nuxtConfig = readFileSync(resolve(projectRoot, 'nuxt.config.ts'), 'utf8')
  assert.match(nuxtConfig, /'\/api\/dev\/\*\*':[\s\S]*?methods:\s*\['GET', 'POST', 'PUT'\]/)
  assert.match(readFileSync(resolve(projectRoot, 'app/pages/sentry-example-page.vue'), 'utf8'), /middleware:\s*\[\s*['"]dev-only['"]\s*\]/)
  for (const configName of ['sentry.client.config.ts', 'server/plugins/sentry-cloudflare.ts']) {
    const source = readFileSync(resolve(projectRoot, configName), 'utf8')
    assert.match(source, /sendClientReports:\s*false/)
    assert.match(source, /enableLogs:\s*false/)
    assert.match(source, /tracesSampleRate:\s*0/)
    assert.match(source, /profilesSampleRate:\s*0/)
  }
})

test('redirects remain internal app routes and reject parser bypasses', () => {
  for (const unsafe of [
    'https://evil.example/app', '//evil.example/app', 'javascript:alert(1)',
    '%2f%2fevil.example/app', '/%2f%2fevil.example/app', '/app/..//evil.example'
  ]) assert.equal(sanitizeAuthRedirect(unsafe), '/app')
  assert.equal(sanitizeAuthRedirect('/app/story?source=signup#today'), '/app/story?source=signup#today')
})

test('native CORS is exact, preflight succeeds, Vary appends, and private responses are no-store', async () => {
  const allowed = event({ method: 'OPTIONS', url: '/api/day/2026-09-13', headers: {
    host: 'api.example.test', origin: 'capacitor://localhost'
  } })
  allowed.response.setHeader('Vary', 'Accept-Encoding')
  assert.equal(await nativeCorsHandler(allowed.event), '')
  assert.equal(allowed.response.statusCode, 204)
  assert.equal(allowed.headers.get('access-control-allow-origin'), 'capacitor://localhost')
  assert.equal(allowed.headers.get('access-control-allow-credentials'), 'true')
  assert.match(String(allowed.headers.get('access-control-allow-headers')), /authorization/)
  assert.match(String(allowed.headers.get('vary')), /Accept-Encoding/)
  assert.match(String(allowed.headers.get('vary')), /Origin/)

  const denied = event({ method: 'OPTIONS', url: '/api/day/2026-09-13', headers: {
    host: 'api.example.test', origin: 'capacitor://evil.example'
  } })
  assert.equal(await nativeCorsHandler(denied.event), undefined)
  assert.equal(denied.headers.has('access-control-allow-origin'), false)

  const owned = event({ method: 'GET', url: '/api/day/2026-09-13' })
  disableCache(owned.event)
  assert.equal(owned.headers.get('cache-control'), 'no-store, no-cache, must-revalidate, proxy-revalidate')
  assert.equal(owned.headers.get('pragma'), 'no-cache')
})

test('auth gives explicit bearer authority precedence and rejects native cookie fallback and malformed headers', async () => {
  const db = await analyticsDb()
  const now = new Date().toISOString()
  try {
    for (const userId of ['account-a', 'account-b']) await db.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,'active',0,?,?)`, args: [userId, now, now]
    })
    setSupabaseServerAuthForTesting({ user: { id: 'account-a' }, client: { auth: { getUser: async (token: string) => ({
      data: { user: token === 'valid-b' ? { id: 'account-b' } : null }, error: token === 'valid-b' ? null : { code: 'invalid' }
    }) } } })
    assert.equal(await requireUserId(event({ headers: { authorization: 'Bearer valid-b', origin: 'capacitor://localhost' } }).event), 'account-b')
    for (const authorization of ['', 'Basic valid-b', 'Bearer', 'Bearer invalid', 'Bearer bad token']) {
      const denied = event({ headers: { authorization, origin: 'http://app.example.test' } })
      await assert.rejects(requireUserId(denied.event), (reason: any) => reason.statusCode === 401)
      assert.match(String(denied.headers.get('cache-control')), /no-store/)
    }
    await assert.rejects(requireUserId(event({ method: 'GET', headers: { origin: 'capacitor://localhost' } }).event), (reason: any) => reason.statusCode === 401)
    await assert.rejects(requireUserId(event({ headers: { origin: 'https://evil.example.test' } }).event), (reason: any) => reason.statusCode === 403)
    assert.equal(await requireUserId(event({ headers: { origin: 'http://app.example.test' } }).event), 'account-a')
    await db.client.execute("UPDATE account_lifecycle SET state='deleting' WHERE user_id='account-b'")
    await assert.rejects(requireUserId(event({ headers: { authorization: 'Bearer valid-b' } }).event), (reason: any) => reason.statusCode === 410)
  } finally { setSupabaseServerAuthForTesting(null); db.close() }
})

test('two-owner content matrix prevents foreign reads, forged parent-child writes, ordering and snapshot bypass', async () => {
  const db = await analyticsDb()
  const now = new Date().toISOString(), date = '2026-01-01'
  const denied = async (work: Promise<unknown>) => assert.rejects(work, (reason: any) => reason.statusCode === 404)
  try {
    // Hosted requests only read the deployment-owned billing projection.
    await syncBillingRuntimeProjection()
    for (const userId of ['a', 'b']) {
      await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,'active',0,?,?)`, args: [userId, now, now] })
      await upsertDayEntry(userId, date, { text: `${userId} PRIVATE JOURNAL`, journalEntry: `${userId} PRIVATE BODY` })
      await db.client.execute({ sql: `INSERT INTO habits(id,user_id,title,start_date,created_at,updated_at) VALUES (?,?,?, ?,?,?)`, args: [`habit-${userId}`, userId, `${userId} PRIVATE HABIT`, date, now, now] })
      await db.client.execute({ sql: `INSERT INTO habit_entries(id,user_id,habit_id,entry_date,note,created_at,updated_at) VALUES (?,?,?,?,?,?,?)`, args: [`entry-${userId}`, userId, `habit-${userId}`, date, `${userId} PRIVATE NOTE`, now, now] })
      await db.client.execute({ sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,category,color_key,created_at,updated_at) VALUES (?,?,? ,?,'day','none','violet',?,?)`, args: [`event-${userId}`, userId, `${userId} PRIVATE EVENT`, date, now, now] })
      await db.client.execute({ sql: `INSERT INTO story_phases(id,user_id,title,start_date,start_date_precision,color_key,sort_order,created_at,updated_at) VALUES (?,?,?,?,'day','violet',0,?,?)`, args: [`phase-${userId}`, userId, `${userId} PRIVATE PHASE`, date, now, now] })
    }
    for (const [pathname, role] of [['users/a/media/media-a/original.jpg', 'original'], ['users/a/media/media-a/thumb.jpg', 'preview']] as const) {
      const reservation = await createMediaUploadReservation({ userId: 'a', mediaId: 'media-a', expectedBytes: 10, contentType: 'image/jpeg', allowedPathnames: [pathname] })
      await completeMediaUploadReservation(reservation.id, [{ pathname, mediaId: 'media-a', role, byteSize: 10 }], 'a')
    }
    await db.client.execute({ sql: `INSERT INTO media(user_id,id,original_pathname,thumb_pathname,original_content_type,thumb_content_type,source,created_at,updated_at) VALUES ('a','media-a','users/a/media/media-a/original.jpg','users/a/media/media-a/thumb.jpg','image/jpeg','image/jpeg','desktop',?,?)`, args: [now, now] })
    await db.client.execute({ sql: `INSERT INTO day_media(user_id,day_date,media_id,sort_order,created_at) VALUES ('a',?,'media-a',0,?)`, args: [date, now] })
    await db.client.execute({ sql: `INSERT INTO story_event_media_drafts(user_id,draft_id,media_id,created_at) VALUES ('a','draft-a','media-a',?)`, args: [now] })
    const draft = await createStoryIngestionDraft({ userId: 'a', requestId: crypto.randomUUID(), sourceKind: 'life_setup_text', typedText: 'a PRIVATE DRAFT' })
    // Warm the existing schema compatibility check before asserting unchanged data.
    await getHabit('b', 'habit-b')
    const snapshotA = async () => {
      const result: Record<string, unknown> = {}
      for (const [table, definition] of Object.entries(expectedSchema)) {
        if (!definition.columns.includes('user_id')) continue
        result[table] = (await db.client.execute(`SELECT * FROM ${table} WHERE user_id='a'`)).rows.map(row => JSON.stringify(row)).sort()
      }
      return result
    }
    const cases: Array<[string, () => Promise<unknown>]> = [
      ['journal read', async () => assert.equal(JSON.stringify(await fetchAppData('b')).includes('a PRIVATE'), false)],
      ['journal same-date write', () => upsertDayEntry('b', date, { text: 'b UPDATED' })],
      ['habit parent read', async () => assert.equal(await getHabit('b', 'habit-a'), null)],
      ['habit child read', async () => assert.deepEqual(await listHabitEntries('b', 'habit-a'), [])],
      ['habit bulk read', async () => assert.equal(JSON.stringify(await listHabitEntriesBulk('b', ['habit-a', 'habit-b'])).includes('a PRIVATE'), false)],
      ['habit parent write', async () => assert.equal(await updateHabit('b', 'habit-a', { title: 'FORGED' }), null)],
      ['habit foreign parent and child', async () => assert.equal(await updateHabitEntry('b', 'habit-a', 'entry-a', { note: 'FORGED' }), null)],
      ['habit own parent foreign child', async () => assert.equal(await updateHabitEntry('b', 'habit-b', 'entry-a', { note: 'FORGED' }), null)],
      ['habit foreign child deletion', () => deleteHabitEntry('b', 'habit-b', 'entry-a')],
      ['habit ordering', () => reorderHabits('b', ['habit-a', 'habit-b'])],
      ['Story phase write', () => denied(updatePhase('b', 'phase-a', { title: 'FORGED' }))],
      ['Story event write', () => denied(updateEvent('b', 'event-a', { title: 'FORGED' }))],
      ['Story draft media read', async () => assert.deepEqual(await listMediaForEventDraft('b', 'draft-a'), [])],
      ['Story draft media attach', () => attachEventDraftMediaToEvent('b', 'draft-a', 'event-b')],
      ['Story draft cleanup', async () => assert.deepEqual(await discardEventMediaDraft('b', 'draft-a'), [])],
      ['Life Setup draft read', () => denied(getStoryIngestionDraft('b', draft.id))],
      ['Life Setup draft write', () => denied(patchStoryIngestionDraft('b', draft.id, { expectedRevision: 1, typedText: 'FORGED' }))],
      ['media read', async () => assert.equal(await getMediaRow('b', 'media-a'), null)],
      ['media rollback', () => detachMediaFromDay('b', date, 'media-a')],
      ['media ordering', async () => assert.deepEqual(await reorderMediaForDay('b', date, ['media-a']), [])],
      ['snapshot identity fields', () => saveAppData('b', { version: 1, userId: 'a', habits: [{ id: 'habit-a', userId: 'a', title: 'FORGED', startDate: date }], days: [{ date, userId: 'a', text: 'FORGED', color: 'neutral', completedHabits: ['habit-a'] }] })]
    ]
    for (const [name, run] of cases) {
      const before = await snapshotA()
      try { await run() } catch (error) { throw new Error(`ownership matrix: ${name}`, { cause: error }) }
      assert.deepEqual(await snapshotA(), before, `${name} changed foreign account state or storage cleanup records`)
    }
  } finally { db.close() }
})

test('burst limiter uses opaque trusted keys and fails safe only for protected hosted work', async () => {
  setRuntimeConfigForTesting({ public: { appEnv: 'production', analytics: { enabled: false }, posthog: {} } })
  const keys: string[] = []
  setBurstRateLimitTestBindings({
    RATE_LIMIT_PUBLIC: { limit: async ({ key }) => { keys.push(key); return { success: true } } }
  })
  const first = event({ headers: { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': 'attacker-a' } })
  const second = event({ headers: { 'cf-connecting-ip': '203.0.113.7', 'x-forwarded-for': 'attacker-b' } })
  assert.equal(await enforceBurstRateLimit(first.event, 'public'), true)
  assert.equal(await enforceBurstRateLimit(second.event, 'public'), true)
  assert.equal(keys[0], keys[1])
  assert.equal(keys[0]?.includes('203.0.113.7'), false)
  assert.equal(keys[0]?.includes('attacker'), false)

  setBurstRateLimitTestBindings({ RATE_LIMIT_PUBLIC: { limit: async () => ({ success: false }) } })
  const limited = event()
  await assert.rejects(enforceBurstRateLimit(limited.event, 'public'), (reason: any) => reason?.statusCode === 429)
  assert.equal(limited.headers.get('retry-after'), 60)

  setBurstRateLimitTestBindings({})
  await assert.rejects(enforceBurstRateLimit(event().event, 'public'), (reason: any) => reason?.statusCode === 503)
  assert.equal(await enforceBurstRateLimit(event().event, 'sentry', undefined, { telemetry: true }), false)
  setBurstRateLimitTestBindings({ RATE_LIMIT_PUBLIC: { limit: async () => { throw new Error('provider private body') } } })
  await assert.rejects(enforceBurstRateLimit(event().event, 'public'), (reason: any) => reason?.statusCode === 503)

  for (const configName of ['wrangler.jsonc', 'wrangler.staging.jsonc']) {
    const source = readFileSync(resolve(projectRoot, configName), 'utf8')
    for (const [binding, limit] of [
      ['RATE_LIMIT_PUBLIC', 12], ['RATE_LIMIT_AI', 20], ['RATE_LIMIT_ACCOUNT', 12],
      ['RATE_LIMIT_UPLOAD', 600], ['RATE_LIMIT_QR_INVALID', 30], ['RATE_LIMIT_SENTRY', 60],
      ['RATE_LIMIT_SEARCH', 120]
    ] as const) {
      assert.match(source, new RegExp(`"name"\\s*:\\s*"${binding}"[\\s\\S]{0,180}"limit"\\s*:\\s*${limit}[\\s\\S]{0,80}"period"\\s*:\\s*60`))
    }
  }
  setBurstRateLimitTestBindings(null)
  setRuntimeConfigForTesting(null)
})

test('app API calls go through useAppApi so native builds reach the API origin with bearer auth', () => {
  // Browser-only code is exempt: the phone-upload page (u/[token]), developer tools, and the public signup count
  // (usePublicFunnel: web only, returns early on native, and needs a keepalive request that useAppApi cannot make).
  const exempt = new Set(['pages/u/[token].vue', 'pages/sentry-example-page.vue', 'composables/usePublicFunnel.ts'])
  const appRoot = resolve(projectRoot, 'app')
  const offenders = filesBelow(appRoot)
    .map(path => path.slice(appRoot.length + 1).replaceAll('\\', '/'))
    .filter(path => /\.(vue|ts)$/.test(path) && !path.startsWith('pages/dev/') && !exempt.has(path))
    .filter(path => /(?:\$fetch(?:\.raw)?(?:<[^>]*>)?|\bfetch)\(\s*['"`]\/api\//.test(readFileSync(resolve(appRoot, path), 'utf8')))
  assert.deepEqual(offenders, [])
})

test('server today: account time zone for defaults, the worldwide range for validating client dates', async () => {
  const now = Date.parse('2026-10-15T20:00:00.000Z') // 01:30 on Oct 16 in India, 20:00 on Oct 15 in UTC
  assert.equal(latestTodayKey(now), '2026-10-16')
  assert.equal(earliestTodayKey(now), '2026-10-15')
  const db = await analyticsDb()
  try {
    assert.equal(await accountTodayKey('no-settings-user', new Date(now)), '2026-10-15', 'falls back to UTC')
    const at = new Date(now).toISOString()
    await db.client.execute({ sql: 'INSERT INTO reminder_account_settings (user_id, timezone, created_at, updated_at) VALUES (?, ?, ?, ?)', args: ['india-user', 'Asia/Kolkata', at, at] })
    await db.client.execute({ sql: 'INSERT INTO reminder_account_settings (user_id, timezone, created_at, updated_at) VALUES (?, ?, ?, ?)', args: ['bad-zone-user', 'Not/AZone', at, at] })
    assert.equal(await accountTodayKey('india-user', new Date(now)), '2026-10-16')
    assert.equal(await accountTodayKey('bad-zone-user', new Date(now)), '2026-10-15', 'an unknown stored zone falls back to UTC')
  } finally {
    db.close()
  }
})

test('native media access tokens are window-stable, bounded and tamper-proof', async () => {
  const previous = process.env.MEDIA_ACCESS_SIGNING_SECRET
  process.env.MEDIA_ACCESS_SIGNING_SECRET = 'test-only-media-access-secret-32-chars'
  const now = Date.parse('2026-10-15T10:00:00.000Z')
  try {
    const first = await createMediaAccessToken('account-user', 'session-1', now)
    const later = await createMediaAccessToken('account-user', 'session-1', now + 60_000)
    assert.ok(first && later)
    assert.equal(first.token, later.token, 'same window, same URL, so device caches keep working')
    assert.ok(first.expiresAt - now > MEDIA_ACCESS_WINDOW_MS && first.expiresAt - now <= 2 * MEDIA_ACCESS_WINDOW_MS)
    assert.deepEqual(await verifyMediaAccessToken(first.token, now), { v: 2, sub: 'account-user', sid: 'session-1', expires: first.expiresAt })
    assert.equal(await verifyMediaAccessToken(first.token, first.expiresAt), null)
    const [body, signature] = first.token.split('.') as [string, string]
    const forged = Buffer.from(JSON.stringify({ v: 2, sub: 'other-user', sid: 'session-1', expires: first.expiresAt })).toString('base64url')
    assert.equal(await verifyMediaAccessToken(`${forged}.${signature}`, now), null)
    assert.equal(await verifyMediaAccessToken(`${body}.${'A'.repeat(43)}`, now), null)
    process.env.MEDIA_ACCESS_SIGNING_SECRET = 'short'
    assert.equal(await createMediaAccessToken('account-user', 'session-1', now), null, 'weak secrets disable media access')
  } finally {
    if (previous === undefined) delete process.env.MEDIA_ACCESS_SIGNING_SECRET
    else process.env.MEDIA_ACCESS_SIGNING_SECRET = previous
  }
})

test('cached media bytes never outlive the access token that authorised them', () => {
  const now = Date.parse('2026-10-16T10:00:00.000Z')
  assert.equal(mediaCacheSeconds(null, now), 86_400, 'cookie and bearer reads: one day')
  assert.equal(mediaCacheSeconds(now + 2 * 86_400_000, now), 86_400)
  assert.equal(mediaCacheSeconds(now + 3_600_000, now), 3_600, 'capped at token expiry')
  assert.equal(mediaCacheSeconds(now - 1, now), 0)
})

test('new QR capabilities omit titles while legacy scope and expiry remain bounded', async () => {
  const previous = process.env.MEDIA_UPLOAD_SESSION_SECRET
  process.env.MEDIA_UPLOAD_SESSION_SECRET = 'test-only-media-secret-32-characters-long'
  const now = Date.parse('2026-09-13T10:00:00.000Z')
  try {
    const created = await createStoryEventDraftMediaUploadSession('account-user', 'draft_id_123', {
      targetKind: 'memory', targetTitle: 'PRIVATE TITLE CANARY', targetId: 'event_id_123'
    }, now)
    assert.equal(created.token.includes('PRIVATE'), false)
    const verified = await verifyMediaUploadToken(created.token, now + 1)
    assert.deepEqual(verified && {
      scope: verified.scope,
      targetId: verified.scope === 'story-event-draft' ? verified.targetId : undefined,
      targetTitle: verified.scope === 'story-event-draft' ? verified.targetTitle : undefined,
      version: verified.version
    }, { scope: 'story-event-draft', targetId: 'event_id_123', targetTitle: undefined, version: 2 })
    assert.equal(await verifyMediaUploadToken(created.token, now + 15 * 60_000 + 1), null)

    const expiresAt = Math.floor((now + 15 * 60_000) / 1000).toString(36)
    const title = Buffer.from('LEGACY PRIVATE TITLE', 'utf8').toString('base64url')
    const payload = `1~d~account-user~draft_id_123~m~${title}~event_id_123~${expiresAt}`
    const signature = crypto.createHmac('sha256', process.env.MEDIA_UPLOAD_SESSION_SECRET)
      .update(payload).digest().subarray(0, 16).toString('base64url')
    const legacy = await verifyMediaUploadToken(`${payload}.${signature}`, now + 1)
    assert.equal(legacy?.version, 1)
    assert.equal(legacy?.scope === 'story-event-draft' ? legacy.targetTitle : undefined, 'LEGACY PRIVATE TITLE')
    assert.equal(await verifyMediaUploadToken(`${payload}.${signature}`, now + 15 * 60_000 + 1), null)
  } finally {
    if (previous === undefined) delete process.env.MEDIA_UPLOAD_SESSION_SECRET
    else process.env.MEDIA_UPLOAD_SESSION_SECRET = previous
  }
})

test('PostHog client control is lazy, generation-fenced, content-free, and revocable', async () => {
  const values = new Map<string, string>([
    ['ph_project_posthog', 'identifier'], ['unrelated', 'keep']
  ])
  let storageUnavailable = false
  const storage = {
    get length() { if (storageUnavailable) throw new Error('storage unavailable'); return values.size },
    key(index: number) { if (storageUnavailable) throw new Error('storage unavailable'); return [...values.keys()][index] ?? null },
    removeItem(key: string) { if (storageUnavailable) throw new Error('storage unavailable'); values.delete(key) }
  }
  let resolveLoader!: (value: any) => void
  const loader = new Promise<any>(resolve => { resolveLoader = resolve })
  const calls: Array<[string, unknown?]> = []
  const fakeClient: any = {
    _requestQueue: { _queue: ['PRIVATE QUEUED'], _clearFlushTimeout: () => calls.push(['clear-timeout']) },
    _retryQueue: { _queue: ['PRIVATE RETRY'] },
    identify: (...args: unknown[]) => calls.push(['identify', args]),
    opt_in_capturing: (value: unknown) => calls.push(['opt-in', value]),
    opt_out_capturing: () => calls.push(['opt-out']),
    reset: (value: unknown) => calls.push(['reset', value]),
    set_config: (value: unknown) => calls.push(['config', value])
  }
  let options: any
  const control = createAnalyticsClientControl({
    globallyEnabled: true,
    publicKey: 'public-project-key',
    host: 'https://analytics.example.test',
    policy: { sources: new Set(['newsletter']) },
    storage,
    loadPostHog: () => loader
  })
  const staleActivation = control.activate('11111111-1111-4111-8111-111111111111')
  control.suspend()
  resolveLoader({ default: { init: (_key: string, input: unknown) => { options = input; return fakeClient } } })
  assert.equal(await staleActivation, null)
  assert.equal(calls.some(([name]) => name === 'identify'), false)
  await control.activate('22222222-2222-4222-8222-222222222222')
  assert.deepEqual(calls.find(([name]) => name === 'identify')?.[1], ['22222222-2222-4222-8222-222222222222'])
  const canary = 'PRIVATE-POSTHOG-CANARY.example/private'
  const sanitized = options.before_send({
    uuid: '99999999-9999-4999-8999-999999999999',
    event: 'public_entry_viewed', timestamp: '2026-09-13T12:00:00.000Z',
    properties: {
      token: 'public-project-key', $device_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      distinct_id: '22222222-2222-4222-8222-222222222222', $insert_id: 'abc12345def67890',
      surface: 'landing', source: 'newsletter',
      $current_url: canary, $initial_referrer: canary, $set: { email: canary }, arbitrary: canary
    }
  })
  assert.equal(JSON.stringify(sanitized).includes(canary), false)
  assert.equal(sanitized.uuid, '99999999-9999-4999-8999-999999999999')
  assert.deepEqual(sanitized.properties, {
    token: 'public-project-key', $device_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
    distinct_id: '22222222-2222-4222-8222-222222222222', $insert_id: 'abc12345def67890',
    surface: 'landing', source: 'newsletter'
  })
  assert.equal(options.autocapture, false)
  assert.equal(options.capture_pageview, false)
  assert.equal(options.disable_session_recording, true)
  assert.equal(options.disable_external_dependency_loading, true)
  assert.equal(options.advanced_disable_flags, true)
  assert.equal(options.person_profiles, 'identified_only')
  assert.equal(options.ip, false)
  assert.equal(options.before_send({ event: 'public_entry_viewed', properties: {
    distinct_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', surface: 'landing', $process_person_profile: false
  } }).properties.$process_person_profile, false)
  control.suspend()
  assert.deepEqual(fakeClient._requestQueue._queue, [])
  assert.deepEqual(fakeClient._retryQueue._queue, [])
  assert.equal(values.has('ph_project_posthog'), false)
  assert.equal(values.get('unrelated'), 'keep')
  storageUnavailable = true
  assert.doesNotThrow(() => control.suspend())
  storageUnavailable = false

  let loaded = false
  const globallyOff = createAnalyticsClientControl({
    globallyEnabled: false, publicKey: 'key', policy: {}, storage,
    loadPostHog: async () => { loaded = true; return { default: { init: () => fakeClient } } }
  })
  assert.equal(await globallyOff.activate('33333333-3333-4333-8333-333333333333'), null)
  assert.equal(loaded, false)
})

test('installed PostHog identify links the anonymous ID and late failures cannot enqueue retries', async () => {
  const sdkRequire = createRequire(resolve(projectRoot, 'package.json'))
  const { PostHog } = sdkRequire(resolve(projectRoot, 'node_modules/posthog-js/lib/src/posthog-core.js'))
  const { RetryQueue } = sdkRequire(resolve(projectRoot, 'node_modules/posthog-js/lib/src/retry-queue.js'))
  const anonymousId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const accountId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const props: Record<string, any> = { distinct_id: anonymousId, $device_id: anonymousId }
  const outbound: any[] = [], requests: any[] = []
  let options: any
  const instance = Object.assign(Object.create(PostHog.prototype), {
    __loaded: true,
    persistence: { get_property: (key: string) => props[key], set_property: (key: string, value: unknown) => { props[key] = value } },
    get_property: (key: string) => props[key],
    register: (values: any) => Object.assign(props, values),
    _register_single: (key: string, value: unknown) => { props[key] = value },
    unregister: (key: string) => { Reflect.deleteProperty(props, key) },
    setPersonPropertiesForFlags() {}, reloadFeatureFlags() {},
    capture: (event: string, properties: any, config: any) => {
      const sanitized = options.before_send({ event, properties: { ...props, ...properties, ...config } })
      if (sanitized) outbound.push(sanitized)
    },
    set_config: (config: any) => { instance.config = { ...instance.config, ...config } },
    opt_in_capturing() {}, opt_out_capturing() {}, reset: () => { props.distinct_id = anonymousId },
    _send_request: (request: any) => requests.push(request)
  })
  instance._retryQueue = new RetryQueue(instance)
  instance._send_retriable_request = (request: any) => instance._retryQueue.retriableRequest(request)
  const control = createAnalyticsClientControl({
    globallyEnabled: true, publicKey: 'key', policy: {}, storage: { length: 0, key: () => null, removeItem() {} },
    loadPostHog: async () => ({ default: { init: (_key, config) => { options = config; instance.config = config; return instance } } })
  })
  await control.activate()
  control.suspend(true)
  assert.equal(control.client(), undefined)
  assert.equal(options.before_send({ event: 'public_entry_viewed', properties: props }), null)
  await control.activate(accountId)
  assert.equal(props.distinct_id, accountId)
  assert.deepEqual(outbound.map(item => item.properties), [{ distinct_id: accountId, $anon_distinct_id: anonymousId, $device_id: anonymousId }])
  instance._send_retriable_request({ url: 'https://analytics.example.test/i/v0/e/', data: 'safe' })
  assert.equal(requests.length, 1)
  control.suspend()
  requests[0].callback({ statusCode: 503 })
  assert.deepEqual(instance._retryQueue._queue, [])
  instance._send_retriable_request({ url: 'https://analytics.example.test/i/v0/e/' })
  assert.equal(requests.length, 1)
  const navigatorDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'navigator')
  try {
    Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { onLine: false } })
    await control.activate()
    instance._send_retriable_request({ url: 'https://analytics.example.test/i/v0/e/' })
    assert.equal(requests.length, 1)
  } finally {
    control.suspend()
    if (navigatorDescriptor) Object.defineProperty(globalThis, 'navigator', navigatorDescriptor)
    else Reflect.deleteProperty(globalThis, 'navigator')
  }
})

test('runtime event contracts reject enriched private values and arbitrary identify properties', () => {
  const canary = 'PRIVATE-CONTENT-https://example.test/journal/2026-09-13'
  for (const reason of ['cancelled', 'pending', 'account_mismatch', 'failed']) {
    assert.equal(sanitizePostHogCapture({
      event: 'purchase_failed', properties: {
        distinct_id: '22222222-2222-4222-8222-222222222222', reason
      }
    })?.properties.reason, reason)
  }
  const eventPayload = sanitizePostHogCapture({
    event: 'life_setup_extraction_result',
    properties: {
      distinct_id: '22222222-2222-4222-8222-222222222222', source_kind: 'life_setup_text', outcome_code: 'committed',
      proposal_count: 4, model: 'gemini-2.5-flash', prompt_version: 'life-setup-v1',
      title: canary, transcript: canary, $current_url: canary, $set: { name: canary }
    }
  })
  assert.equal(JSON.stringify(eventPayload).includes(canary), false)
  assert.equal((eventPayload as any)?.properties?.proposal_count, 4)
  assert.equal(sanitizePostHogCapture({ event: 'unknown_private_event', properties: { value: canary } }), null)
  assert.deepEqual(sanitizePostHogCapture({
    event: '$identify', properties: {
      distinct_id: '22222222-2222-4222-8222-222222222222',
      $anon_distinct_id: '44444444-4444-4444-8444-444444444444',
      $set: { email: canary }
    }
  }), { event: '$identify', properties: {
    distinct_id: '22222222-2222-4222-8222-222222222222',
    $anon_distinct_id: '44444444-4444-4444-8444-444444444444'
  } })
  assert.deepEqual(sanitizePostHogCapture({
    event: 'signup_completed', properties: { distinct_id: '22222222-2222-4222-8222-222222222222', source: 'looks-safe-but-unconfigured', medium: 'also-unconfigured' }
  }, { sources: new Set(['newsletter']), media: new Set(['email']) }), {
    event: 'signup_completed', properties: { distinct_id: '22222222-2222-4222-8222-222222222222' }
  })
  assert.equal(sanitizePostHogCapture({
    event: 'day_logged', properties: { distinct_id: 'private_email_example_com', source: 'journal' }
  }), null)
  assert.deepEqual(sanitizePostHogCapture({
    event: 'activation_completed', properties: {
      distinct_id: '22222222-2222-4222-8222-222222222222',
      activation_version: 2, hours_to_activation: 999, title: canary
    }
  }), {
    event: 'activation_completed',
    properties: { distinct_id: '22222222-2222-4222-8222-222222222222', hours_to_activation: 168 }
  })
})

test('the actual analytics wrapper rejects unknown events and private identities before capture', () => {
  const root = globalThis as any
  const prior = {
    useRuntimeConfig: root.useRuntimeConfig,
    useAnalyticsConsent: root.useAnalyticsConsent,
    useNuxtApp: root.useNuxtApp,
    computed: root.computed
  }
  const captures: Array<[string, Record<string, unknown>]> = []
  const activations: string[] = []
  root.useRuntimeConfig = () => ({ public: {
    analytics: { enabled: true, sources: 'newsletter' }, posthog: { publicKey: 'project-key' }
  } })
  root.useAnalyticsConsent = () => ({ enabled: ref(true), ownerId: ref('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb') })
  root.useNuxtApp = () => ({
    $posthog: () => ({ capture: (name: string, properties: Record<string, unknown>) => captures.push([name, properties]) }),
    $analyticsControl: { activate: async (id: string) => { activations.push(id) } }
  })
  root.computed = computed
  try {
    const analytics = useAnalytics()
    assert.equal(analytics.capture('unknown_private_event' as any, { value: 'PRIVATE' } as any), false)
    assert.equal(analytics.capture('public_entry_viewed', {
      surface: 'landing', source: 'newsletter', title: 'PRIVATE'
    } as any), true)
    assert.deepEqual(captures, [['public_entry_viewed', { surface: 'landing', source: 'newsletter' }]])
    assert.equal(analytics.identifyUser('person@example.test'), false)
    assert.equal(analytics.identifyUser('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'), false)
    assert.equal(analytics.identifyUser('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'), true)
    assert.deepEqual(activations, ['bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'])
  } finally {
    Object.assign(root, prior)
  }
})

test('API error responses preserve safe domain errors and replace unexpected details with an opaque ID', async () => {
  const safe = event({ url: '/api/account/exports' })
  await apiErrorHandler(Object.assign(new Error('not exposed'), {
    statusCode: 429, statusMessage: 'Too many requests', data: { code: 'rate_limited' }
  }) as any, safe.event, {} as any)
  assert.deepEqual(JSON.parse(safe.body()), {
    error: true, statusCode: 429, statusMessage: 'Too many requests',
    message: 'Too many requests', data: { code: 'rate_limited' }
  })
  assert.equal(safe.headers.get('x-error-id'), undefined)

  const canary = 'PRIVATE-ERROR-CANARY?token=secret'
  const unexpected = event({ url: `/api/day/${canary}` })
  const logs: string[] = []
  const originalConsoleError = console.error
  console.error = (...values: unknown[]) => { logs.push(values.join(' ')) }
  try {
    await apiErrorHandler(Object.assign(new Error(canary), {
      statusCode: 500, statusMessage: canary, unhandled: true, data: { cause: canary }, cause: new Error(canary)
    }) as any, unexpected.event, {} as any)
  } finally {
    console.error = originalConsoleError
  }
  const body = JSON.parse(unexpected.body())
  assert.deepEqual(body, {
    error: true, statusCode: 500, statusMessage: 'Server Error',
    message: 'Unexpected server error.', errorId: body.errorId
  })
  assert.match(body.errorId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  assert.equal(unexpected.headers.get('x-error-id'), body.errorId)
  assert.equal(unexpected.headers.get('cache-control'), 'no-store')
  assert.equal(`${unexpected.body()}${logs.join(' ')}`.includes(canary), false)
})

test('consent, signup, activation, occurrence time, revocation, and global-off dispatch are durable', async () => {
  const db = await analyticsDb()
  setRuntimeConfigForTesting({
    public: {
      appEnv: 'test', analytics: { enabled: true, sources: 'newsletter', media: 'email', campaigns: 'launch' },
      posthog: { publicKey: 'public-test-key', host: 'https://analytics.example.test' }
    }
  })
  const userId = '11111111-1111-4111-8111-111111111111'
  const signupAt = '2026-09-13T00:00:00.000Z'
  try {
    await db.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [userId, signupAt, signupAt]
    })
    assert.equal(await enqueueBillingAnalytics(userId, 'day_logged', 'unknown-consent', { source: 'journal' }), false)
    await updateAnalyticsConsent({ userId, state: 'allowed', source: 'anonymous', expectedRevision: 0, now: signupAt })
    await initializeAnalyticsMeasurement({ userId, verifiedSignupAt: signupAt, now: new Date(signupAt) })
    assert.deepEqual((await db.client.execute({
      sql: `SELECT cohort_eligible,(SELECT count(*) FROM billing_analytics_outbox outbox
        WHERE outbox.user_id=? AND outbox.event_name='signup_completed') AS signups
        FROM account_analytics_measurement WHERE user_id=?`, args: [userId, userId]
    })).rows[0], { cohort_eligible: 0, signups: 0 })
    await initializeAnalyticsMeasurement({
      userId, verifiedSignupAt: signupAt, now: new Date(signupAt),
      acquisition: { source: 'newsletter', medium: 'email', campaign: 'launch' }, signupHandshake: true
    })
    await initializeAnalyticsMeasurement({
      userId, verifiedSignupAt: signupAt, now: new Date(signupAt),
      acquisition: { source: 'PRIVATE-RETRY', medium: 'PRIVATE-RETRY', campaign: 'PRIVATE-RETRY' }, signupHandshake: true
    })
    let rows = await db.client.execute("SELECT event_name,occurred_at,properties_json FROM billing_analytics_outbox WHERE event_name='signup_completed'")
    assert.equal(rows.rows.length, 1)
    assert.equal(rows.rows[0]?.occurred_at, signupAt)
    assert.equal(String(rows.rows[0]?.properties_json).includes('PRIVATE-RETRY'), false)

    const observed = '2026-09-13T00:10:00.000Z'
    assert.equal(await recordAnalyticsStoryView(userId, '77777777-7777-4777-8777-777777777777', 'story', new Date('2026-09-13T00:05:00.000Z')), true)
    for (const [index, kind] of ['event', 'event', 'phase'].entries()) {
      if (kind === 'event') {
        await db.client.execute({
          sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,
            category,color_key,created_at,updated_at) VALUES (?,?,'private title','2020-01-01','day','none','violet',?,?)`,
          args: [`event-${index}`, userId, observed, observed]
        })
      } else {
        await db.client.execute({
          sql: `INSERT INTO story_phases(id,user_id,title,start_date,start_date_precision,
            color_key,sort_order,created_at,updated_at)
            VALUES (?,?,'private phase','2010-01-01','day','violet',0,?,?)`,
          args: [`phase-${index}`, userId, observed, observed]
        })
      }
    }
    assert.equal(await recordAnalyticsQualifyingAction(userId, new Date('2026-09-13T01:00:00.000Z')), true)
    assert.equal(await recordAnalyticsStoryThreshold(userId, new Date('2026-09-13T02:00:00.000Z')), true)
    assert.equal(await recordAnalyticsStoryView(userId, '88888888-8888-4888-8888-888888888888', 'story', new Date('2026-09-13T03:00:00.000Z')), true)
    assert.equal(await recordAnalyticsStoryView(userId, '88888888-8888-4888-8888-888888888888', 'story', new Date('2026-09-13T04:00:00.000Z')), true)
    rows = await db.client.execute(`SELECT event_name,occurred_at,count(*) AS n FROM billing_analytics_outbox
      WHERE event_name IN ('story_viewed','activation_completed') GROUP BY event_name,occurred_at ORDER BY event_name,occurred_at`)
    assert.deepEqual(rows.rows, [
      { event_name: 'activation_completed', occurred_at: '2026-09-13T03:00:00.000Z', n: 1 },
      { event_name: 'story_viewed', occurred_at: '2026-09-13T00:05:00.000Z', n: 1 },
      { event_name: 'story_viewed', occurred_at: '2026-09-13T03:00:00.000Z', n: 1 }
    ])
    const measurement = (await db.client.execute({
      sql: `SELECT qualifying_action_at,story_threshold_at,story_viewed_at,activated_at
        FROM account_analytics_measurement WHERE user_id=?`, args: [userId]
    })).rows[0]
    assert.deepEqual(measurement, {
      qualifying_action_at: '2026-09-13T01:00:00.000Z',
      story_threshold_at: '2026-09-13T02:00:00.000Z',
      story_viewed_at: '2026-09-13T03:00:00.000Z',
      activated_at: '2026-09-13T03:00:00.000Z'
    })

    await updateAnalyticsConsent({
      userId, state: 'denied', source: 'account', expectedRevision: 1, now: '2026-09-13T05:00:00.000Z'
    })
    await assert.rejects(updateAnalyticsConsent({
      userId, state: 'allowed', source: 'account', expectedRevision: 1, now: '2026-09-13T05:01:00.000Z'
    }), (reason: any) => reason?.statusCode === 409)
    const consent = (await db.client.execute('SELECT state,revision FROM analytics_consent WHERE user_id=?', [userId])).rows[0]
    assert.deepEqual(consent, { state: 'denied', revision: 2 })
    assert.equal((await db.client.execute('SELECT count(*) AS n FROM account_analytics_measurement WHERE user_id=?', [userId])).rows[0]?.n, 0)
    const suppressed = await db.client.execute(`SELECT status,properties_json FROM billing_analytics_outbox
      WHERE user_id=? ORDER BY created_at`, [userId])
    assert.ok(suppressed.rows.length >= 3)
    assert.ok(suppressed.rows.every(row => row.status === 'suppressed' && row.properties_json === '{}'))

    const globalOffUser = '22222222-2222-4222-8222-222222222222'
    await db.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [globalOffUser, signupAt, signupAt]
    })
    await updateAnalyticsConsent({ userId: globalOffUser, state: 'allowed', source: 'account', expectedRevision: 0, now: signupAt })
    await enqueueBillingAnalytics(globalOffUser, 'day_logged', 'global-off-event', { source: 'journal' }, signupAt)
    setRuntimeConfigForTesting({ public: { analytics: { enabled: false }, posthog: {} } })
    assert.deepEqual(await deliverDueBillingAnalytics(), { attempted: 1, failed: 0 })
    assert.deepEqual((await db.client.execute(`SELECT status,properties_json,diagnostic_code
      FROM billing_analytics_outbox WHERE dedupe_key='global-off-event'`)).rows[0], {
      status: 'suppressed', properties_json: '{}', diagnostic_code: 'analytics_disabled'
    })
    assert.equal(await enqueueBillingAnalytics(globalOffUser, 'day_logged', 'never-queued', { source: 'journal' }), false)
  } finally {
    db.close()
    setRuntimeConfigForTesting(null)
  }
})

test('delayed facts cannot backfill consent gaps, exceed retry limits, or fabricate an early Story threshold', async () => {
  const db = await analyticsDb()
  setRuntimeConfigForTesting({ public: { analytics: { enabled: true }, posthog: { publicKey: 'key' } } })
  const userId = '11111111-1111-4111-8111-111111111111'
  const start = '2026-09-13T00:00:00.000Z', later = '2026-09-13T01:00:00.000Z'
  try {
    await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,'active',0,?,?)`, args: [userId, start, start] })
    await updateAnalyticsConsent({ userId, state: 'allowed', expectedRevision: 0, source: 'account', now: later })
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date(start) })
    assert.equal((await db.client.execute('SELECT count(*) n FROM billing_analytics_outbox')).rows[0]?.n, 0)
    assert.equal((await db.client.execute('SELECT last_action_at FROM retention_activity_state')).rows[0]?.last_action_at, start, 'operational ledger still records pre-consent work')
    await recordRetentionActivity(userId, { actionKind: 'journal', now: new Date(later) })
    assert.equal((await db.client.execute('SELECT occurred_at FROM billing_analytics_outbox')).rows[0]?.occurred_at, later)
    await updateAnalyticsConsent({ userId, state: 'denied', expectedRevision: 1, source: 'account', now: '2026-09-13T02:00:00.000Z' })
    await assert.rejects(updateAnalyticsConsent({ userId, state: 'allowed', expectedRevision: 2, source: 'anonymous' }), (reason: any) => reason.statusCode === 409)
    const resumed = '2026-09-13T04:00:00.000Z'
    await updateAnalyticsConsent({ userId, state: 'allowed', expectedRevision: 2, source: 'account', now: resumed })
    await enqueueBillingAnalytics(userId, 'retention_action_completed', 'gap-action', { action_kind: 'habit' }, '2026-09-13T03:00:00.000Z')
    assert.equal((await db.client.execute("SELECT count(*) n FROM billing_analytics_outbox WHERE dedupe_key='gap-action'")).rows[0]?.n, 0)
    for (const [index, stamp] of [resumed, '2026-09-13T05:00:00.000Z', '2026-09-13T06:00:00.000Z'].entries()) {
      await db.client.execute({ sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,category,color_key,created_at,updated_at) VALUES (?,?,'private','2020-01-01','day','none','violet',?,?)`, args: [`delayed-${index}`, userId, stamp, stamp] })
    }
    assert.equal(await recordAnalyticsStoryThreshold(userId, new Date(resumed)), false)
    assert.equal(await recordAnalyticsStoryThreshold(userId, new Date('2026-09-13T06:00:00.000Z')), true)
    assert.equal((await db.client.execute('SELECT story_threshold_at FROM account_analytics_measurement')).rows[0]?.story_threshold_at, '2026-09-13T06:00:00.000Z')
    for (const key of ['too-old', 'attempt-cap']) await enqueueBillingAnalytics(userId, 'day_logged', key, { source: 'journal' })
    await db.client.execute("UPDATE billing_analytics_outbox SET created_at='2020-01-01T00:00:00.000Z' WHERE dedupe_key='too-old'")
    await db.client.execute("UPDATE billing_analytics_outbox SET status='processing',attempts=10,lease_expires_at='2020-01-01T00:00:00.000Z' WHERE dedupe_key='attempt-cap'")
    assert.deepEqual(await claimBillingAnalytics(), [])
    assert.ok((await db.client.execute("SELECT status,properties_json FROM billing_analytics_outbox WHERE dedupe_key IN ('too-old','attempt-cap')")).rows.every(row => row.status === 'discarded' && row.properties_json === '{}'))
    setRuntimeConfigForTesting({ public: { analytics: { enabled: false }, posthog: { publicKey: 'key' } } })
    assert.equal(await initializeAnalyticsMeasurement({ userId, verifiedSignupAt: start, signupHandshake: true }), false)
    assert.equal((await db.client.execute('SELECT verified_signup_at FROM account_analytics_measurement')).rows[0]?.verified_signup_at, null)
  } finally { setRuntimeConfigForTesting(null); db.close() }
})

test('daily usage batches select consenting accounts before the limit', async () => {
  const db = await analyticsDb()
  setRuntimeConfigForTesting({ public: { analytics: { enabled: true }, posthog: { publicKey: 'key' } } })
  const stamp = '2026-01-01T00:00:00.000Z'
  try {
    for (const userId of ['a-denied', 'b-allowed']) {
      await db.client.execute({ sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at) VALUES (?,'active',0,?,?)`, args: [userId, stamp, stamp] })
      await db.client.execute({ sql: `INSERT INTO billing_access_projection(user_id,environment,plan,policy_version,media_accounting_state,updated_at) VALUES (?,'sandbox','free',1,'ready',?)`, args: [userId, stamp] })
      await updateAnalyticsConsent({ userId, state: userId === 'a-denied' ? 'denied' : 'allowed', expectedRevision: 0, source: 'account', now: stamp })
    }
    await enqueueDailyBillingUsage(1)
    assert.deepEqual((await db.client.execute("SELECT user_id FROM billing_analytics_outbox WHERE event_name='billing_usage_snapshot'")).rows, [{ user_id: 'b-allowed' }])
  } finally { setRuntimeConfigForTesting(null); db.close() }
})

test('activation is order-independent at 168 hours and rejects an expired or empty cohort', async () => {
  const db = await analyticsDb()
  setRuntimeConfigForTesting({
    public: {
      appEnv: 'test', analytics: { enabled: true, sources: '', media: '', campaigns: '' },
      posthog: { publicKey: 'public-test-key', host: 'https://analytics.example.test' }
    }
  })
  const exactUser = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa'
  const expiredUser = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb'
  const lateUser = 'cccccccc-cccc-4ccc-8ccc-cccccccccccd'
  const postSignupUser = 'fddddddd-dddd-4ddd-8ddd-dddddddddddd'
  const signupAt = '2026-01-01T00:00:00.000Z'
  const observedAt = '2026-01-01T00:01:00.000Z'
  const prepare = async (userId: string) => {
    await db.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [userId, signupAt, signupAt]
    })
    await updateAnalyticsConsent({ userId, state: 'allowed', source: 'anonymous', expectedRevision: 0, now: signupAt })
    await initializeAnalyticsMeasurement({ userId, verifiedSignupAt: signupAt, now: new Date(signupAt), signupHandshake: true })
    assert.equal(await recordAnalyticsStoryThreshold(userId, new Date(observedAt)), false)
    for (let index = 0; index < 3; index += 1) {
      await db.client.execute({
        sql: `INSERT INTO story_events(id,user_id,title,event_date,event_date_precision,
          category,color_key,created_at,updated_at) VALUES (?,?,'private title','2020-01-01','day','none','violet',?,?)`,
        args: [`${userId}-event-${index}`, userId, observedAt, observedAt]
      })
    }
  }
  try {
    await prepare(exactUser)
    assert.equal(await recordAnalyticsStoryThreshold(exactUser, new Date('2026-01-01T01:00:00.000Z')), true)
    assert.equal(await recordAnalyticsStoryView(
      exactUser, 'cccccccc-cccc-4ccc-8ccc-ccccccccccca', 'story', new Date(observedAt)
    ), true)
    assert.equal((await db.client.execute({
      sql: 'SELECT story_viewed_at FROM account_analytics_measurement WHERE user_id=?', args: [exactUser]
    })).rows[0]?.story_viewed_at, null)
    assert.equal(await recordAnalyticsStoryView(
      exactUser, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'story', new Date('2026-01-01T02:00:00.000Z')
    ), true)
    assert.equal(await recordAnalyticsQualifyingAction(exactUser, new Date('2026-01-08T00:00:00.000Z')), true)
    assert.deepEqual((await db.client.execute({
      sql: `SELECT occurred_at,properties_json FROM billing_analytics_outbox
        WHERE user_id=? AND event_name='activation_completed'`, args: [exactUser]
    })).rows[0], {
      occurred_at: '2026-01-08T00:00:00.000Z',
      properties_json: JSON.stringify({ activation_version: 1, hours_to_activation: 168, story_count_band: '3' })
    })

    await prepare(expiredUser)
    assert.equal(await recordAnalyticsStoryThreshold(expiredUser, new Date('2026-01-01T01:00:00.000Z')), true)
    assert.equal(await recordAnalyticsQualifyingAction(expiredUser, new Date('2026-01-01T02:00:00.000Z')), true)
    assert.equal(await recordAnalyticsStoryView(
      expiredUser, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'story', new Date('2026-01-08T00:00:00.001Z')
    ), true)
    assert.equal((await db.client.execute({
      sql: `SELECT count(*) AS n FROM billing_analytics_outbox
        WHERE user_id=? AND event_name='activation_completed'`, args: [expiredUser]
    })).rows[0]?.n, 0)
    assert.equal((await db.client.execute({
      sql: 'SELECT activated_at FROM account_analytics_measurement WHERE user_id=?', args: [expiredUser]
    })).rows[0]?.activated_at, null)

    for (const [userId, source, observedAt] of [
      [lateUser, 'anonymous', '2026-01-09T00:00:00.000Z'],
      [postSignupUser, 'account', '2026-01-01T00:01:00.000Z']
    ] as const) {
      await db.client.execute({
        sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
          VALUES (?,'active',0,?,?)`, args: [userId, signupAt, signupAt]
      })
      await updateAnalyticsConsent({ userId, state: 'allowed', source, expectedRevision: 0, now: observedAt })
      await initializeAnalyticsMeasurement({ userId, verifiedSignupAt: signupAt, now: new Date(observedAt), signupHandshake: true })
      assert.deepEqual((await db.client.execute({
        sql: `SELECT cohort_eligible,signup_emitted_at FROM account_analytics_measurement WHERE user_id=?`, args: [userId]
      })).rows[0], { cohort_eligible: 0, signup_emitted_at: null })
      assert.equal((await db.client.execute({
        sql: `SELECT count(*) AS n FROM billing_analytics_outbox WHERE user_id=? AND event_name='signup_completed'`, args: [userId]
      })).rows[0]?.n, 0)
    }
  } finally {
    db.close()
    setRuntimeConfigForTesting(null)
  }
})

test('server analytics final transport keeps only safe properties and opaque UUID identities', async () => {
  const db = await analyticsDb()
  const userId = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee'
  const now = '2026-09-13T12:00:00.000Z'
  setRuntimeConfigForTesting({
    public: {
      analytics: { enabled: true, sources: '', media: '', campaigns: '' },
      posthog: { publicKey: 'public-test-key', host: 'https://analytics.example.test/private-prefix' }
    }
  })
  const root = globalThis as any
  const previousFetch = root.$fetch
  const requests: Array<{ url: string; options: any }> = []
  root.$fetch = async (url: string, options: any) => { requests.push({ url, options }); return { status: 1 } }
  const canary = 'PRIVATE-OUTBOX-CANARY?token=secret'
  try {
    await db.client.execute({
      sql: `INSERT INTO account_lifecycle(user_id,state,content_revision,created_at,updated_at)
        VALUES (?,'active',0,?,?)`, args: [userId, now, now]
    })
    await updateAnalyticsConsent({ userId, state: 'allowed', source: 'account', expectedRevision: 0, now })
    assert.deepEqual(await deliverBillingAnalyticsEvent(userId, 'day_logged', canary, {
      source: 'journal', title: canary
    } as any, now), { delivered: true, disabled: false, consentDenied: false, invalidIdentity: false })
    assert.equal(requests.length, 1)
    assert.equal(requests[0]?.url, 'https://analytics.example.test/e/')
    const body = requests[0]?.options.body
    assert.equal(JSON.stringify(body).includes(canary), false)
    assert.match(body.uuid, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    assert.equal(body.uuid, body.properties.$insert_id)
    assert.deepEqual(body.properties, {
      token: 'public-test-key', distinct_id: userId, $insert_id: body.uuid,
      $lib: 'tracker-app-server', $geoip_disable: true, source: 'journal'
    })
    assert.equal((await deliverBillingAnalyticsEvent(
      'person@example.test', 'day_logged', 'another-id', { source: 'journal' }, now
    )).invalidIdentity, true)
    assert.equal(requests.length, 1)
  } finally {
    root.$fetch = previousFetch
    db.close()
    setRuntimeConfigForTesting(null)
  }
})

test('Sentry tunnel rebuilds one bounded event and always targets the configured project', async () => {
  const configuredDsn = 'https://00000000000000000000000000000000@fixture.sentry.invalid/1'
  setRuntimeConfigForTesting({
    sentry: { dsn: configuredDsn },
    public: { appEnv: 'production', analytics: { enabled: false }, posthog: {}, sentry: {} }
  })
  setBurstRateLimitTestBindings({ RATE_LIMIT_SENTRY: { limit: async () => ({ success: true }) } })
  const canary = 'PRIVATE-SENTRY-CANARY.example/journal?token=secret'
  const incoming = createEnvelope<any>(
    { event_id: '0123456789abcdef0123456789abcdef', dsn: 'https://attacker@evil.example/9' },
    [[{ type: 'event' }, {
      event_id: '0123456789abcdef0123456789abcdef', release: '1.2.3', environment: 'production',
      message: canary, level: 'error', platform: 'node',
      exception: { values: [{ type: 'TypeError', value: canary, stacktrace: { frames: [{
        filename: '/workspace/server/api/day/[date].put.ts', lineno: 14, context_line: canary, vars: { value: canary }
      }] } }] },
      request: { url: `https://allmydays.co/api/day/${canary}`, method: 'PUT', data: canary, headers: { authorization: canary } },
      breadcrumbs: [{ category: 'console', message: canary }], extra: { value: canary }, tags: { private: canary }
    }]]
  )
  const originalFetch = globalThis.fetch
  let outboundUrl = ''
  let outboundBody: any
  let outboundSignal: AbortSignal | undefined
  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    outboundUrl = String(url)
    outboundBody = init?.body
    outboundSignal = init?.signal ?? undefined
    return new Response('', { status: 200 })
  }) as typeof fetch
  try {
    const request = event({ body: serializeEnvelope(incoming) as any, headers: { 'cf-connecting-ip': '203.0.113.9' } })
    assert.equal(await sentryTunnelHandler(request.event), 'Accepted')
    assert.equal(request.response.statusCode, 202)
    assert.equal(request.headers.get('cache-control'), 'no-store')
    assert.equal(request.headers.get('referrer-policy'), 'no-referrer')
    assert.equal(request.headers.get('x-content-type-options'), 'nosniff')
    assert.equal(outboundUrl, getEnvelopeEndpointWithUrlEncodedAuth(makeDsn(configuredDsn)!))
    assert.ok(outboundSignal instanceof AbortSignal)
    const parsed = parseEnvelope(outboundBody)
    assert.equal(parsed[1].length, 1)
    assert.equal(parsed[1][0]?.[0]?.type, 'event')
    const finalBytes = typeof outboundBody === 'string' ? outboundBody : new TextDecoder().decode(outboundBody)
    assert.equal(finalBytes.includes(canary), false)
    assert.equal(finalBytes.includes('evil.example'), false)
    assert.match(finalBytes, /application_error/)
    assert.match(finalBytes, /server\/api\/day/)

    const malformed = event({ body: 'not-an-envelope', headers: { 'cf-connecting-ip': '203.0.113.9' } })
    assert.equal(await sentryTunnelHandler(malformed.event), 'Invalid envelope')
    assert.equal(malformed.response.statusCode, 400)
    const transaction = createEnvelope<any>({}, [[{ type: 'transaction' }, { transaction: canary }]])
    const unsupported = event({ body: serializeEnvelope(transaction) as any, headers: { 'cf-connecting-ip': '203.0.113.9' } })
    assert.equal(await sentryTunnelHandler(unsupported.event), 'Unsupported envelope')
    assert.equal(unsupported.response.statusCode, 400)
    const disguised = event({ body: serializeEnvelope(createEnvelope<any>({}, [[{ type: 'event' }, { type: 'transaction', transaction: canary }]])) as any,
      headers: { 'cf-connecting-ip': '203.0.113.9' } })
    assert.equal(await sentryTunnelHandler(disguised.event), 'Invalid event')
    assert.equal(disguised.response.statusCode, 400)
    const oversize = event({ body: new Uint8Array(), headers: {
      'cf-connecting-ip': '203.0.113.9', 'content-length': String(256 * 1024 + 1)
    } })
    await assert.rejects(sentryTunnelHandler(oversize.event), (reason: any) => reason?.statusCode === 413)
  } finally {
    globalThis.fetch = originalFetch
    setBurstRateLimitTestBindings(null)
    setRuntimeConfigForTesting(null)
  }
})

test('landing videos are served as byte ranges through the Worker ASSETS binding, and only the listed files', async () => {
  const { EventEmitter } = await import('node:events')
  const { createEvent } = await import('h3')
  const file = Uint8Array.from({ length: 1000 }, (_, index) => index % 251)
  const fetched: string[] = []
  const assets = { fetch: async (url: string) => { fetched.push(url); return new Response(file, { headers: { etag: '"v1"', 'content-type': 'video/mp4' } }) } }
  let lastResponse: { statusCode?: number; headers: Record<string, string> } | undefined
  const call = async (name: string, headers: Record<string, string> = {}, env: object | null = { ASSETS: assets }, handler = landingVideo) => {
    const request = Object.assign(new EventEmitter() as any, { method: 'GET', url: `/api/landing/video/${name}`, headers: { host: 'preview.example.test', ...headers } })
    const response = Object.assign(new EventEmitter() as any, {
      headers: {} as Record<string, string>, setHeader(key: string, value: string) { this.headers[key.toLowerCase()] = value },
      getHeader() {}, removeHeader() {}, end() {}
    })
    lastResponse = response
    const event = createEvent(request, response)
    event.context.params = { name }
    // Where Nitro's cloudflare-module handler puts the Worker env for a request.
    if (env) event.context._platform = { cloudflare: { env } }
    return handler(event)
  }

  const partial = await call('a-year-ago-today.mp4', { range: 'bytes=100-199' }) as Response
  assert.equal(partial.status, 206)
  assert.equal(partial.headers.get('content-range'), 'bytes 100-199/1000')
  assert.deepEqual(new Uint8Array(await partial.arrayBuffer()), file.slice(100, 200))
  assert.equal(fetched[0], 'http://preview.example.test/landing/film/a-year-ago-today.mp4')
  const whole = await call('keep.mp4') as Response
  assert.equal(whole.status, 200)
  assert.equal(whole.headers.get('accept-ranges'), 'bytes')
  assert.equal((await call('keep.mp4', { range: 'bytes=5000-' }) as Response).status, 416)
  // A range for another copy than the client holds gets the whole file.
  assert.equal((await call('keep.mp4', { range: 'bytes=0-9', 'if-range': '"old"' }) as Response).status, 200)
  await assert.rejects(call('nuxt.config.ts'), (error: any) => error.statusCode === 404)
  const fetchedBefore = fetched.length
  for (const inherited of ['constructor', 'toString', '__proto__', 'hasOwnProperty']) {
    await assert.rejects(call(inherited), (error: any) => error.statusCode === 404, inherited)
  }
  assert.equal(fetched.length, fetchedBefore, 'inherited names never reach the ASSETS binding')
  const missing = { ASSETS: { fetch: async () => new Response(null, { status: 404 }) } }
  const html = { ASSETS: { fetch: async () => new Response('<html>', { headers: { 'content-type': 'text/html' } }) } }
  const notFound = (error: any) => error.statusCode === 404
  for (const available of [false, true]) {
    const handler = createLandingVideoHandler(available)
    await assert.rejects(call('keep.mp4', {}, missing, handler), notFound)
    await assert.rejects(call('keep.mp4', {}, html, handler), notFound)
    if (available) {
      await call('keep.mp4', {}, null, handler)
      assert.equal(lastResponse?.statusCode, 302)
      assert.equal(lastResponse?.headers.location, '/landing/keep.mp4')
    } else {
      await assert.rejects(call('keep.mp4', {}, null, handler), notFound)
    }
  }
  if (LANDING_MEDIA_AVAILABLE) {
    await call('keep.mp4', {}, null)
    assert.equal(lastResponse?.headers.location, '/landing/keep.mp4')
  } else {
    await assert.rejects(call('keep.mp4', {}, null), notFound)
  }
})
