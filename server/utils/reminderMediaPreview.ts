import { and, eq, sql } from 'drizzle-orm';
import { useRuntimeConfig } from '#imports';
import { z } from 'zod';
import { getResurfacingExclusionIdentity } from '~~/lib/domain/home';
import { reminderOutboxPayloadSchema } from '~~/lib/domain/reminders';
import { getDb } from '~~/server/db/client';
import { media, reminderDeliveryOutbox } from '~~/server/db/schema';
import { fetchResurfacingCard } from '~~/server/db/repositories/home';

export const REMINDER_PREVIEW_MAX_BYTES = 1_000_000;
const DOMAIN = 'all-my-days:notification-thumbnail:v1:';
const claimsSchema = z.object({
  v: z.literal(1), occurrenceId: z.string().uuid(), mediaId: z.string().min(1).max(128),
  expires: z.number().int().positive()
}).strict();
type PreviewClaims = z.infer<typeof claimsSchema>;

function previewConfig() {
  const config = useRuntimeConfig();
  // Cloudflare bindings are provided after module initialization. In particular,
  // a live Off must override an On baked into the build, including during cron.
  const env = (globalThis as typeof globalThis & { __env__?: Record<string, unknown> }).__env__;
  const secret = String(env?.REMINDER_MEDIA_SIGNING_SECRET
    ?? (config.reminders?.mediaSigningSecret || process.env.REMINDER_MEDIA_SIGNING_SECRET || ''));
  const enabled = env?.NUXT_REMINDERS_RICH_MEDIA_ENABLED !== undefined
    ? env.NUXT_REMINDERS_RICH_MEDIA_ENABLED === 'true'
    : config.reminders?.richMediaEnabled === true || process.env.NUXT_REMINDERS_RICH_MEDIA_ENABLED === 'true';
  try {
    const origin = new URL(String(env?.NUXT_PUBLIC_WEB_ORIGIN ?? config.public.webOrigin));
    if (!enabled || secret.length < 32 || origin.protocol !== 'https:' || origin.username || origin.password
      || origin.pathname !== '/' || origin.search || origin.hash) return null;
    return { secret, origin: origin.origin };
  } catch { return null; }
}

async function previewSigningKey(secret: string, usage: 'sign' | 'verify') {
  // Nitro's Cloudflare bundle can stub Node HMAC APIs even with nodejs_compat.
  return crypto.subtle.importKey('raw', new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' }, false, [usage]);
}

export async function signReminderPreview(claims: PreviewClaims, secret: string) {
  const body = Buffer.from(JSON.stringify(claimsSchema.parse(claims))).toString('base64url');
  const key = await previewSigningKey(secret, 'sign');
  const signature = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(DOMAIN + body));
  return `${body}.${Buffer.from(signature).toString('base64url')}`;
}

export async function verifyReminderPreview(token: string, secret: string, now = new Date()): Promise<PreviewClaims | null> {
  if (secret.length < 32 || token.length > 1024 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(token)) return null;
  try {
    const [body, signature] = token.split('.') as [string, string];
    const key = await previewSigningKey(secret, 'verify');
    if (!await crypto.subtle.verify('HMAC', key, new Uint8Array(Buffer.from(signature, 'base64url')),
      new TextEncoder().encode(DOMAIN + body))) return null;
    const parsed = claimsSchema.safeParse(JSON.parse(Buffer.from(body, 'base64url').toString('utf8')));
    if (!parsed.success || parsed.data.expires <= now.getTime()
      || parsed.data.expires > now.getTime() + 60 * 60_000) return null;
    return parsed.data;
  } catch { return null; }
}

/** Re-authorize the exact attachment on every fetch; a capability is not permanent media authority. */
export async function authorizedReminderPreview(claims: PreviewClaims, now = new Date()) {
  if (claims.expires <= now.getTime()) return null;
  const row = await getDb().select().from(reminderDeliveryOutbox).where(and(
    eq(reminderDeliveryOutbox.id, claims.occurrenceId), eq(reminderDeliveryOutbox.kind, 'resurfacing'),
    sql`${reminderDeliveryOutbox.submittedAt} IS NOT NULL`,
    sql`${reminderDeliveryOutbox.status} IN ('processing','accepted','delivered','unknown')`,
    sql`EXISTS (SELECT 1 FROM account_lifecycle a WHERE a.user_id=${reminderDeliveryOutbox.userId} AND a.state='active')`,
    sql`EXISTS (SELECT 1 FROM reminder_account_settings a WHERE a.user_id=${reminderDeliveryOutbox.userId}
      AND a.delivery_opt_in=1 AND a.photo_previews_enabled=1)`,
    sql`EXISTS (SELECT 1 FROM push_device_tokens d WHERE d.user_id=${reminderDeliveryOutbox.userId}
      AND d.device_id=${reminderDeliveryOutbox.targetDeviceId} AND d.enabled=1 AND d.revoked_at IS NULL AND d.notification_media_version=1)`,
    sql`NOT EXISTS (SELECT 1 FROM json_each(${reminderDeliveryOutbox.payload},'$.scheduleRefs') ref
      WHERE NOT EXISTS (SELECT 1 FROM reminder_schedules s WHERE s.user_id=${reminderDeliveryOutbox.userId}
        AND s.id=json_extract(ref.value,'$.id') AND s.kind='resurfacing' AND s.enabled=1
        AND s.revision=json_extract(ref.value,'$.revision')))`
  )).get();
  if (!row || claims.expires > Date.parse(row.expiresAt) + 15 * 60_000) return null;
  let payload;
  try { payload = reminderOutboxPayloadSchema.parse(JSON.parse(row.payload)); } catch { return null; }
  if (payload.occurrenceId !== row.id || payload.kind !== 'resurfacing' || payload.localDate !== row.localDay
    || !payload.scheduleRefs.length || !payload.sourceIdentity || !payload.sourceKind || !payload.resurfacingKey
    || payload.sourceKind === 'habit-reminder') return null;
  const exclusion = getResurfacingExclusionIdentity(payload.sourceKind, payload.sourceIdentity);
  if (!exclusion) return null;
  const related = payload.sourceKind === 'journal-day' || payload.sourceKind === 'media-day'
    ? sql`EXISTS (SELECT 1 FROM day_media l JOIN days s ON s.user_id=l.user_id AND s.date=l.day_date
        WHERE l.user_id=${row.userId} AND l.day_date=${exclusion.sourceId} AND l.media_id=${claims.mediaId})`
    : payload.sourceKind === 'story-event'
      ? sql`EXISTS (SELECT 1 FROM story_event_media l JOIN story_events s ON s.user_id=l.user_id AND s.id=l.event_id
          WHERE l.user_id=${row.userId} AND l.event_id=${exclusion.sourceId} AND l.media_id=${claims.mediaId})`
      : sql`EXISTS (SELECT 1 FROM story_phase_media l JOIN story_phases s ON s.user_id=l.user_id AND s.id=l.phase_id
          WHERE l.user_id=${row.userId} AND l.phase_id=${exclusion.sourceId} AND l.media_id=${claims.mediaId})`;
  return await getDb().select().from(media).where(and(
    eq(media.userId, row.userId), eq(media.id, claims.mediaId), sql`${media.mediaKind} IN ('image','video')`, related,
    sql`${media.thumbContentType} IN ('image/jpeg','image/png') AND ${media.thumbBytes} > 0 AND ${media.thumbBytes} <= ${REMINDER_PREVIEW_MAX_BYTES}`,
    sql`NOT EXISTS (SELECT 1 FROM home_resurfacing_suppressions s WHERE s.user_id=${row.userId}
      AND ((s.scope='day' AND s.for_date=${row.localDay})
        OR (s.scope='source' AND s.source_kind=${exclusion.sourceKind} AND s.source_id=${exclusion.sourceId})))`
  )).get() ?? null;
}

export async function resolveReminderPreview(token: string, now = new Date()) {
  const config = previewConfig();
  if (!config) return null;
  const claims = await verifyReminderPreview(token, config.secret, now);
  if (!claims) return null;
  const row = await authorizedReminderPreview(claims, now);
  return row ? { claims, row } : null;
}

/** Optional enhancement only: failures must leave the underlying text push intact. */
export async function reminderPreviewUrl(occurrenceId: string, device: { deviceId: string; notificationMediaVersion: number }, now: Date) {
  const config = previewConfig();
  if (!config || device.notificationMediaVersion !== 1) return null;
  const occurrence = await getDb().select().from(reminderDeliveryOutbox).where(eq(reminderDeliveryOutbox.id, occurrenceId)).get();
  if (!occurrence || occurrence.kind !== 'resurfacing' || occurrence.targetDeviceId !== device.deviceId) return null;
  const payload = reminderOutboxPayloadSchema.parse(JSON.parse(occurrence.payload));
  const card = await fetchResurfacingCard(occurrence.userId, occurrence.localDay);
  if (!card || card.resurfacingKey !== payload.resurfacingKey || card.sourceId !== payload.sourceIdentity) return null;
  const expires = Math.min(now.getTime() + 60 * 60_000, Date.parse(occurrence.expiresAt) + 15 * 60_000);
  // Preserve card order and reuse only the saved image/poster thumbnail, never video bytes.
  for (const item of card.media) {
    if (item.mediaKind !== 'image' && item.mediaKind !== 'video') continue;
    const claims: PreviewClaims = { v: 1, occurrenceId, mediaId: item.mediaId, expires };
    if (await authorizedReminderPreview(claims, now)) {
      return `${config.origin}/api/notifications/preview/${await signReminderPreview(claims, config.secret)}`;
    }
  }
  return null;
}
