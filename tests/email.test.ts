import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import test from 'node:test';
import { createClient } from '@libsql/client';
import { drizzle } from 'drizzle-orm/libsql';
import { expectedSchema, expectedTriggersAndIndexes } from '../lib/database/schemaDefinition';
import { runNativeD1Batch } from '../lib/database/d1Batch';
import * as schema from '../server/db/schema';
import { setDbClientForTesting, setD1BatchExecutorForTesting } from '../server/db/client';
import { claimDueEmails, cleanupEmailOutbox, enqueueEmail, finishEmail, EMAIL_MAX_ATTEMPTS } from '../server/db/repositories/emailOutbox';
import { buildHookEmails, hookPayloadSchema, UnsupportedHookAction, verifyHookSignature } from '../server/utils/email/supabaseHook';
import { processEmailOutbox } from '../server/utils/email/outbox';
import { authTemplates, queuedTemplates } from '../server/utils/email/templates';
import { setEmailTransportForTesting, EmailDeliveryError, type OutgoingEmail } from '../server/utils/email/transport';
import { adminEmailFilter, confirmedAccountFor, EXISTING_ACCOUNT_COOLDOWN_MS, EXISTING_ACCOUNT_DAILY_LIMIT, EXISTING_ACCOUNT_TEMPLATE, notifyExistingAccountSignup, setExistingAccountLookupForTesting } from '../server/utils/email/existingAccountNotice';
import type { EmailConfig } from '../server/utils/email/config';

const config: EmailConfig = {
  enabled: true,
  fromAuth: 'All My Days <no-reply@notify.example.com>',
  fromBilling: 'All My Days <billing@notify.example.com>',
  replyTo: 'support@example.com',
  hookSecret: `v1,whsec_${Buffer.from('test-hook-secret-bytes').toString('base64')}`,
  supabaseUrl: 'https://project.supabase.co'
};

function sign(body: string, id = 'msg_1', timestamp = Math.floor(Date.now() / 1000)) {
  const key = Buffer.from(config.hookSecret.replace('v1,whsec_', ''), 'base64');
  const signature = crypto.createHmac('sha256', key).update(`${id}.${timestamp}.${body}`).digest('base64');
  return { id, timestamp: String(timestamp), signature: `v1,${signature}` };
}

function payload(action: string, overrides: { user?: Record<string, unknown>; data?: Record<string, unknown> } = {}) {
  return hookPayloadSchema.parse({
    user: { id: 'user-1', email: 'old@example.com', ...overrides.user },
    email_data: {
      token: '123456', token_hash: 'hash-a', redirect_to: 'https://app.example.com/confirm?source=signup',
      email_action_type: action, token_new: '', token_hash_new: '', ...overrides.data
    }
  });
}

test('hook signatures accept Standard Webhooks v1 and reject tampering, staleness and bad secrets', () => {
  const body = JSON.stringify({ hello: 'world' });
  const headers = sign(body);
  assert.equal(verifyHookSignature(body, headers, config.hookSecret), true);
  assert.equal(verifyHookSignature(`${body} `, headers, config.hookSecret), false);
  assert.equal(verifyHookSignature(body, { ...headers, signature: `v1,AAAA ${headers.signature}` }, config.hookSecret), true);
  assert.equal(verifyHookSignature(body, sign(body, 'msg_1', Math.floor(Date.now() / 1000) - 10 * 60), config.hookSecret), false);
  assert.equal(verifyHookSignature(body, headers, `v1,whsec_${Buffer.from('other').toString('base64')}`), false);
  assert.equal(verifyHookSignature(body, { ...headers, signature: null }, config.hookSecret), false);
  assert.equal(verifyHookSignature(body, headers, ''), false);
});

test('signup and recovery emails verify their own token hash on our pages, on any device', () => {
  // Signup: Supabase verify would hand back a PKCE code only the signing-up browser can exchange.
  const [signup] = buildHookEmails(payload('signup'), config);
  const url = new URL(signup!.html.match(/href="([^"]+)"/)![1]!.replace(/&amp;/g, '&'));
  assert.equal(url.origin + url.pathname, 'https://app.example.com/confirm');
  assert.equal(url.searchParams.get('source'), 'signup');
  assert.equal(url.searchParams.get('token_hash'), 'hash-a');
  assert.equal(url.searchParams.get('type'), 'signup');
  const [withRedirect] = buildHookEmails(payload('signup', { data: { redirect_to: 'https://app.example.com/confirm?source=signup&redirect=%2Fpricing' } }), config);
  const kept = new URL(withRedirect!.html.match(/href="([^"]+)"/)![1]!.replace(/&amp;/g, '&'));
  assert.equal(kept.searchParams.get('redirect'), '/pricing');
  const [siteUrl] = buildHookEmails(payload('signup', { data: { redirect_to: 'https://app.example.com/' } }), config);
  const fallback = new URL(siteUrl!.html.match(/href="([^"]+)"/)![1]!.replace(/&amp;/g, '&'));
  assert.equal(fallback.origin + fallback.pathname + fallback.searchParams.get('source'), 'https://app.example.com/confirmsignup');
  assert.equal(signup!.to, 'old@example.com');
  assert.equal(signup!.from, config.fromAuth);
  assert.equal(signup!.replyTo, config.replyTo);
  assert.match(signup!.text, /123456/);

  // Recovery verifies its own token hash on our page, never through a PKCE code (T0042).
  const [recovery] = buildHookEmails(payload('recovery'), config);
  const reset = new URL(recovery!.html.match(/href="([^"]+)"/)![1]!.replace(/&amp;/g, '&'));
  assert.equal(reset.origin + reset.pathname, 'https://app.example.com/update-password');
  assert.equal(reset.searchParams.get('token_hash'), 'hash-a');
  assert.equal(reset.searchParams.get('type'), 'recovery');
});

test('signup confirmation leads with the code; the link is the alternative', () => {
  const [signup] = buildHookEmails(payload('signup'), config);
  const html = signup!.html;
  assert.match(html, /font-size:30px[^>]*>123456</, 'code renders in the large code block');
  assert.ok(html.indexOf('123456') < html.indexOf('href='), 'code appears before the button');
  const lines = signup!.text.split('\n');
  const codeLine = lines.indexOf('123456');
  assert.ok(codeLine >= 0, 'code sits on its own line in the text part');
  assert.ok(codeLine < lines.findIndex(line => line.includes('hash-a')), 'code comes before the link');
});

test('one-time codes carry no sign-in link', () => {
  for (const action of ['magiclink', 'email', 'reauthentication']) {
    const [message] = buildHookEmails(payload(action), config);
    assert.match(message!.text, /123456/);
    assert.doesNotMatch(message!.html, /href=/);
    assert.doesNotMatch(message!.text, /hash-a/);
  }
});

test('secure email change sends two emails with the reversed token-hash mapping', () => {
  const messages = buildHookEmails(payload('email_change', {
    user: { new_email: 'new@example.com' },
    data: { token: '111111', token_hash: 'hash-for-new', token_new: '222222', token_hash_new: 'hash-for-current' }
  }), config);
  assert.equal(messages.length, 2);
  const [current, next] = messages;
  assert.equal(current!.to, 'old@example.com');
  assert.match(current!.text, /token=hash-for-current/);
  assert.match(current!.text, /111111/);
  assert.equal(next!.to, 'new@example.com');
  assert.match(next!.text, /token=hash-for-new/);
  assert.match(next!.text, /222222/);

  const single = buildHookEmails(payload('email_change', {
    user: { new_email: 'new@example.com' }, data: { token_hash: 'only-hash' }
  }), config);
  assert.equal(single.length, 1);
  assert.equal(single[0]!.to, 'new@example.com');
  assert.match(single[0]!.text, /token=only-hash/);
});

test('templates escape interpolated values and unknown actions are rejected', () => {
  const [message] = buildHookEmails(payload('email_change', {
    user: { new_email: '<script>x</script>@example.com' }, data: { token_hash: 'h', token_hash_new: 'hn' }
  }), config);
  assert.doesNotMatch(message!.html, /<script>/);
  assert.match(message!.html, /&lt;script&gt;/);
  const [notice] = buildHookEmails(payload('password_changed_notification'), config);
  assert.match(notice!.subject, /Security notice/);
  assert.throws(() => buildHookEmails(payload('something_new'), config), UnsupportedHookAction);
  assert.throws(() => buildHookEmails(payload('signup', { user: { email: '' } }), config), UnsupportedHookAction);
});

test('billing notice templates render money, dates and plain text', () => {
  const samples: Record<string, Record<string, unknown>> = {
    'billing.receipt': { amountMinor: 199900, currency: 'INR', cadence: 'annual', first: true, periodEndsAt: '2027-01-01T00:00:00.000Z', renews: true },
    'billing.renewal_reminder': { amountMinor: 4999, currency: 'USD', renewsAt: '2027-01-01T00:00:00.000Z' },
    'billing.payment_failed': { graceEndsAt: '2026-02-08T00:00:00.000Z' },
    'billing.renewal_stopped': { accessUntil: '2026-02-01T00:00:00.000Z' },
    'billing.refund': { amountMinor: 799, currency: 'USD' }
  };
  for (const [name, data] of Object.entries(samples)) {
    const rendered = queuedTemplates[name]!(data);
    assert.ok(rendered.subject && rendered.html.includes('<html') && rendered.text.length > 20, name);
  }
  assert.match(queuedTemplates['billing.receipt']!(samples['billing.receipt']!).text, /₹1,999/);
  assert.match(queuedTemplates['billing.renewal_reminder']!(samples['billing.renewal_reminder']!).text, /\$49\.99[\s\S]*1 January 2027|1 January 2027[\s\S]*\$49\.99/);
});

test('every template carries the brand header (mark image + live name), the reason and the support line', () => {
  const rendered = [
    authTemplates.confirmSignup({ url: 'https://x.test/a', code: '123456' }),
    authTemplates.invite({ url: 'https://x.test/a' }),
    authTemplates.verificationCode({ code: '123456' }),
    authTemplates.resetPassword({ url: 'https://x.test/a' }),
    authTemplates.confirmEmailChange({ url: 'https://x.test/a', code: '123456', target: 'current', newEmail: 'n@x.test' }),
    authTemplates.reauthentication({ code: '123456' }),
    authTemplates.securityNotice({ message: 'Your password changed.' }),
    queuedTemplates['billing.renewal_stopped']!({ accessUntil: '2026-02-01T00:00:00.000Z' })
  ];
  for (const email of rendered) {
    assert.match(email.html, /<img src="https?:\/\/[^"]+\/email\/mark-v1-2x\.png" width="29" height="40" alt=""/, email.subject);
    assert.match(email.html, /<td class="ink"[^>]*>All My Days<\/td>/, email.subject);
    assert.match(email.html, /prefers-color-scheme: dark/, email.subject);
    assert.match(email.html, /You’re receiving this because[^<]+<br>Questions\? Write to support@allmydays\.co/, email.subject);
    assert.match(email.text, /You’re receiving this because.+\nQuestions\? Write to support@allmydays\.co$/, email.subject);
    assert.doesNotMatch(email.html + email.text, /replying to this email/, email.subject);
  }
});

async function setup() {
  const client = createClient({ url: ':memory:' });
  for (const table of Object.values(expectedSchema)) await client.execute(table.createSql);
  await client.execute('CREATE TABLE user_preferences (user_id TEXT PRIMARY KEY, prefs TEXT NOT NULL, updated_at TEXT NOT NULL)');
  for (const statement of expectedTriggersAndIndexes) await client.execute(statement);
  setDbClientForTesting(drizzle(client, { schema }) as any);
  const binding = {
    prepare(sql: string) {
      return { sql, args: [], bind: (...args: unknown[]) => ({ sql, args }) };
    },
    async batch(statements: Array<{ sql: string; args: unknown[] }>) {
      const results = await client.batch(statements as any, 'write');
      return results.map(result => ({ success: true, results: result.rows }));
    }
  };
  setD1BatchExecutorForTesting(statements => runNativeD1Batch(binding, statements));
  const previous = { enabled: process.env.NUXT_EMAIL_ENABLED, billing: process.env.EMAIL_FROM_BILLING };
  process.env.NUXT_EMAIL_ENABLED = 'true';
  process.env.EMAIL_FROM_BILLING = config.fromBilling;
  queuedTemplates['test.notice'] = data => ({ subject: `Notice ${String(data.n)}`, html: '<p>x</p>', text: 'x' });
  return {
    client,
    async row(key: string) {
      return (await client.execute({ sql: 'SELECT * FROM email_outbox WHERE idempotency_key=?', args: [key] })).rows[0];
    },
    close() {
      delete queuedTemplates['test.notice'];
      for (const [name, value] of [['NUXT_EMAIL_ENABLED', previous.enabled], ['EMAIL_FROM_BILLING', previous.billing]] as const) {
        if (value === undefined) Reflect.deleteProperty(process.env, name); else process.env[name] = value;
      }
      setEmailTransportForTesting(null);
      setDbClientForTesting(null);
      setD1BatchExecutorForTesting(null);
      client.close();
    }
  };
}

test('outbox delivers once per idempotency key and scrubs the payload after sending', async () => {
  const state = await setup();
  try {
    const sent: OutgoingEmail[] = [];
    setEmailTransportForTesting(async message => { sent.push(message); return { messageId: 'm-1' }; });
    const input = { userId: 'u1', category: 'billing' as const, template: 'test.notice', idempotencyKey: 'k1', to: 'a@example.com', data: { n: 1 } };
    await enqueueEmail(input);
    await enqueueEmail({ ...input, data: { n: 2 } });
    await processEmailOutbox();
    await processEmailOutbox();
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.subject, 'Notice 1');
    assert.equal(sent[0]!.from, config.fromBilling);
    const row = await state.row('k1');
    assert.equal(row!.status, 'sent');
    assert.equal(row!.provider_message_id, 'm-1');
    assert.equal(row!.data_json, '{}');
  } finally {
    state.close();
  }
});

test('outbox retries temporary failures with backoff, discards rejections and unknown templates', async () => {
  const state = await setup();
  try {
    setEmailTransportForTesting(async () => { throw new EmailDeliveryError('provider_temporary', true); });
    await enqueueEmail({ userId: 'u1', category: 'billing', template: 'test.notice', idempotencyKey: 'temp', to: 'a@example.com', data: { n: 1 } });
    await processEmailOutbox();
    let row = await state.row('temp');
    assert.equal(row!.status, 'failed');
    assert.equal(row!.diagnostic_code, 'provider_temporary');
    assert.ok(Date.parse(String(row!.next_attempt_at)) > Date.now());
    await processEmailOutbox();
    assert.equal((await state.row('temp'))!.attempts, 1, 'not retried before backoff');

    setEmailTransportForTesting(async () => { throw new EmailDeliveryError('provider_rejected', false); });
    await enqueueEmail({ userId: 'u1', category: 'billing', template: 'test.notice', idempotencyKey: 'rej', to: 'bad', data: {} });
    await enqueueEmail({ userId: 'u1', category: 'billing', template: 'missing.template', idempotencyKey: 'unk', to: 'a@example.com', data: {} });
    await processEmailOutbox();
    assert.equal((await state.row('rej'))!.status, 'discarded');
    row = await state.row('unk');
    assert.equal(row!.status, 'discarded');
    assert.equal(row!.diagnostic_code, 'unknown_template');

    await state.client.execute({ sql: `UPDATE email_outbox SET attempts=?, next_attempt_at=? WHERE idempotency_key='temp'`,
      args: [EMAIL_MAX_ATTEMPTS, new Date(0).toISOString()] });
    assert.equal((await claimDueEmails()).length, 0);
    assert.equal((await state.row('temp'))!.status, 'discarded');
  } finally {
    state.close();
  }
});

test('stale leases are reclaimed, disabled email leaves the queue untouched, and old rows are cleaned up', async () => {
  const state = await setup();
  try {
    await enqueueEmail({ userId: 'u1', category: 'billing', template: 'test.notice', idempotencyKey: 'lease', to: 'a@example.com', data: { n: 1 } });
    const [first] = await claimDueEmails(5, -1);
    assert.ok(first);
    const [second] = await claimDueEmails(5);
    assert.ok(second, 'expired lease is reclaimable');
    await finishEmail(first!.id, first!.leaseToken!, { kind: 'sent', messageId: 'stale' });
    assert.equal((await state.row('lease'))!.status, 'processing', 'stale lease holder cannot finish');

    process.env.NUXT_EMAIL_ENABLED = 'false';
    await enqueueEmail({ userId: 'u1', category: 'billing', template: 'test.notice', idempotencyKey: 'off', to: 'a@example.com', data: {} });
    await processEmailOutbox();
    assert.equal((await state.row('off'))!.status, 'pending');

    await finishEmail(second!.id, second!.leaseToken!, { kind: 'sent', messageId: 'm' });
    await cleanupEmailOutbox(new Date(Date.now() + 31 * 24 * 60 * 60_000));
    assert.equal(await state.row('lease'), undefined);
    assert.ok(await state.row('off'));
  } finally {
    state.close();
  }
});

test('migrations create the same email_outbox contract as the reset schema', async () => {
  const client = createClient({ url: ':memory:' });
  try {
    const migrations = resolve(process.cwd(), 'server/db/migrations');
    for (const file of readdirSync(migrations).filter(file => file.endsWith('.sql')).sort()) {
      await client.executeMultiple(readFileSync(resolve(migrations, file), 'utf8'));
    }
    const columns = await client.execute('PRAGMA table_info(email_outbox)');
    assert.deepEqual(columns.rows.map(row => row.name).sort(), [...expectedSchema.email_outbox.columns].sort());
    const indexes = await client.execute("SELECT name FROM sqlite_master WHERE type='index' AND tbl_name='email_outbox'");
    const names = indexes.rows.map(row => String(row.name));
    for (const name of ['idx_email_outbox_due', 'idx_email_outbox_user', 'idx_email_outbox_cleanup']) assert.ok(names.includes(name), name);
  } finally {
    client.close();
  }
});

test('an existing account is matched exactly, confirmed and active only', () => {
  const users = [
    { id: 'u-sub', email: 'xa@example.com', email_confirmed_at: '2026-01-01T00:00:00Z' },
    { id: 'u-1', email: 'A@Example.com', email_confirmed_at: '2026-01-01T00:00:00Z', app_metadata: { providers: ['email', 'google', 7] } }
  ];
  assert.deepEqual(confirmedAccountFor(users, 'a@example.com'), { id: 'u-1', email: 'A@Example.com', providers: ['email', 'google'] });
  assert.equal(confirmedAccountFor(users, 'b@example.com'), null);
  assert.equal(confirmedAccountFor([{ id: 'u-2', email: 'a@example.com', email_confirmed_at: null }], 'a@example.com'), null);
  assert.equal(confirmedAccountFor([{ id: 'u-3', email: 'a@example.com', email_confirmed_at: '2026-01-01T00:00:00Z', banned_until: '2999-01-01T00:00:00Z' }], 'a@example.com'), null);
});

test('the existing-account notice names how the account signs in and links to sign-in only', () => {
  const render = queuedTemplates[EXISTING_ACCOUNT_TEMPLATE]!;
  const password = render({ providers: ['email'] });
  assert.equal(password.subject, 'You already have an All My Days account');
  assert.match(password.text, /Sign in with this email and your password\. If you’ve forgotten it, choose “Forgot password\?”/);
  assert.match(render({ providers: ['google'] }).text, /Sign in with “Continue with Google”\./);
  assert.match(render({ providers: ['email', 'apple'] }).text, /your password, or with “Continue with Apple”\./);
  assert.match(render({}).text, /Sign in with this email and your password/);
  assert.equal((password.html.match(/href="/g) ?? []).length, 1);
  assert.match(password.html, /href="https?:\/\/[^"]+\/login"/);
  assert.match(password.html, /You’re receiving this because[^<]+<br>Questions\? Write to support@allmydays\.co/);
});

test('signup with a confirmed address queues one notice per hour, three a day, none while deleting; the scheduler sends it', async () => {
  const state = await setup();
  const previousAuth = process.env.EMAIL_FROM_AUTH;
  process.env.EMAIL_FROM_AUTH = config.fromAuth;
  const notices = async (userId = 'u-owner') => (await state.client.execute({
    sql: 'SELECT count(*) AS n FROM email_outbox WHERE user_id=? AND template=?', args: [userId, EXISTING_ACCOUNT_TEMPLATE]
  })).rows[0]!.n;
  try {
    const sent: OutgoingEmail[] = [];
    setEmailTransportForTesting(async message => { sent.push(message); return { messageId: `m-${sent.length}` }; });
    setExistingAccountLookupForTesting(async email => email === 'owner@example.com'
      ? { id: 'u-owner', email: 'Owner@example.com', providers: ['apple'] }
      : email === 'leaving@example.com' ? { id: 'u-leaving', email, providers: ['email'] } : null);
    // Real time: the outbox discards rows older than its 3-day delivery window.
    const now = Date.now();
    await Promise.all([notifyExistingAccountSignup('owner@example.com', now), notifyExistingAccountSignup('owner@example.com', now)]);
    await notifyExistingAccountSignup('owner@example.com', now + EXISTING_ACCOUNT_COOLDOWN_MS - 1);
    await notifyExistingAccountSignup('stranger@example.com', now);
    assert.equal(await notices(), 1);
    assert.equal(sent.length, 0);
    await processEmailOutbox(5);
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.to, 'Owner@example.com');
    assert.equal(sent[0]!.from, config.fromAuth);
    assert.match(sent[0]!.text, /“Continue with Apple”/);

    for (let hour = 1; hour <= 3; hour += 1) await notifyExistingAccountSignup('owner@example.com', now + hour * EXISTING_ACCOUNT_COOLDOWN_MS + 1);
    assert.equal(await notices(), EXISTING_ACCOUNT_DAILY_LIMIT);
    await notifyExistingAccountSignup('owner@example.com', now + 24 * 60 * 60_000 + 1);
    assert.equal(await notices(), EXISTING_ACCOUNT_DAILY_LIMIT + 1);

    await state.client.execute({ sql: `INSERT INTO account_lifecycle (user_id,state,content_revision,created_at,updated_at)
      VALUES ('u-leaving','deleting',0,?,?)`, args: [new Date(now).toISOString(), new Date(now).toISOString()] });
    await notifyExistingAccountSignup('leaving@example.com', now);
    assert.equal(await notices('u-leaving'), 0);

    setExistingAccountLookupForTesting(async () => { throw new Error('lookup_503'); });
    await notifyExistingAccountSignup('owner@example.com', now + 3 * 24 * 60 * 60_000);
    assert.equal(await notices(), EXISTING_ACCOUNT_DAILY_LIMIT + 1);
  } finally {
    setExistingAccountLookupForTesting(null);
    if (previousAuth === undefined) Reflect.deleteProperty(process.env, 'EMAIL_FROM_AUTH'); else process.env.EMAIL_FROM_AUTH = previousAuth;
    state.close();
  }
});

test('the admin email filter escapes LIKE wildcards', () => {
  assert.equal(adminEmailFilter('first_last+50%@example.com'), 'first\\_last+50\\%@example.com');
  assert.equal(adminEmailFilter('plain@example.com'), 'plain@example.com');
});
