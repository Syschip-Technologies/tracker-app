import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveReminderPreview, signReminderPreview } from '../server/utils/reminderMediaPreview'
import { setRuntimeConfigForTesting } from './support/nuxt-imports'
import { setDbClientForTesting } from '../server/db/client'

test('preview configuration uses live Cloudflare bindings, including fail-closed overrides', async () => {
  const scope = globalThis as typeof globalThis & { __env__?: Record<string, unknown> }
  const previous = scope.__env__
  const secret = 'test-only-live-signing-secret-32-characters'
  const token = await signReminderPreview({ v: 1, occurrenceId: '11111111-1111-4111-8111-111111111111', mediaId: 'photo', expires: Date.now() + 60000 }, secret)
  let authorizations = 0
  setDbClientForTesting({ select: () => ({ from: () => ({ where: () => ({ get: async () => { authorizations++; return null } }) }) }) } as any)
  try {
    setRuntimeConfigForTesting({ reminders: { richMediaEnabled: false, mediaSigningSecret: '' }, public: { webOrigin: 'http://localhost:3105' } })
    scope.__env__ = { NUXT_REMINDERS_RICH_MEDIA_ENABLED: 'true', REMINDER_MEDIA_SIGNING_SECRET: secret, NUXT_PUBLIC_WEB_ORIGIN: 'https://preview.example.test' }
    assert.equal(await resolveReminderPreview(token), null)
    assert.equal(authorizations, 1, 'live flag, secret and origin must reach database authorization')
    setRuntimeConfigForTesting({ reminders: { richMediaEnabled: true, mediaSigningSecret: secret }, public: { webOrigin: 'https://preview.example.test' } })
    for (const overrides of [
      { NUXT_REMINDERS_RICH_MEDIA_ENABLED: 'false' },
      { REMINDER_MEDIA_SIGNING_SECRET: '' },
      { NUXT_PUBLIC_WEB_ORIGIN: 'http://invalid.test' }
    ]) {
      scope.__env__ = { NUXT_REMINDERS_RICH_MEDIA_ENABLED: 'true', REMINDER_MEDIA_SIGNING_SECRET: secret, NUXT_PUBLIC_WEB_ORIGIN: 'https://preview.example.test', ...overrides }
      assert.equal(await resolveReminderPreview(token), null)
      assert.equal(authorizations, 1, 'live invalid/Off configuration must not fall back to baked-in On')
    }
  } finally {
    if (previous === undefined) delete scope.__env__
    else scope.__env__ = previous
    setRuntimeConfigForTesting(null)
    setDbClientForTesting(null)
  }
})
