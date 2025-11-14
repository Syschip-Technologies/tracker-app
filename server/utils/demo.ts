import { createHmac } from 'node:crypto';
import { getCookie, setCookie, type H3Event } from 'h3';
import { desc, eq } from 'drizzle-orm';
import { db } from '~~/server/database/client';
import { dayHabits, days, habitConfigVersions, habitEntries, habits } from '~~/server/database/schema';
import { DEMO_AUTH_COOKIE, DEMO_MODE_COOKIE, DEMO_SESSION_TTL_SECONDS } from '~~/lib/constants/demo';
import { createHabit, createHabitEntry } from '~~/server/database/repositories/habits';
import type { HabitCreateInput, HabitEntryInput } from '~~/lib/domain/habits';

const DEMO_SECRET = process.env.DEMO_SESSION_SECRET || 'dev-demo-secret';
export const DEMO_BASE_USER_ID = 'demo-base-user';

export type DemoSession = {
  uid: string;
  issuedAt: number;
  expiresAt: number;
  version: number;
};

const baseCookieOptions = () => ({
  secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const,
  path: '/',
});

function signPayload(payload: string) {
  const hmac = createHmac('sha256', DEMO_SECRET);
  hmac.update(payload);
  return hmac.digest('base64url');
}

function encodeSession(session: DemoSession) {
  const payload = Buffer.from(JSON.stringify(session)).toString('base64url');
  const sig = signPayload(payload);
  return `${payload}.${sig}`;
}

function decodeSession(token: string | undefined | null): DemoSession | null {
  if (!token) return null;
  const [payload, sig] = token.split('.');
  if (!payload || !sig) return null;
  const expected = signPayload(payload);
  if (expected !== sig) return null;
  try {
    const decoded = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as DemoSession;
    if (!decoded?.uid || typeof decoded.uid !== 'string') return null;
    if (typeof decoded.expiresAt !== 'number' || decoded.expiresAt <= Date.now()) return null;
    return decoded;
  } catch {
    return null;
  }
}

export function getDemoSession(event: H3Event): DemoSession | null {
  const token = getCookie(event, DEMO_AUTH_COOKIE);
  const session = decodeSession(token);
  if (!session) {
    return null;
  }
  return session;
}

function writeDemoCookies(event: H3Event, session: DemoSession) {
  const opts = baseCookieOptions();
  setCookie(event, DEMO_AUTH_COOKIE, encodeSession(session), {
    ...opts,
    httpOnly: true,
    maxAge: DEMO_SESSION_TTL_SECONDS
  });
  setCookie(event, DEMO_MODE_COOKIE, String(session.expiresAt), {
    ...opts,
    httpOnly: false,
    maxAge: DEMO_SESSION_TTL_SECONDS
  });
}

export function clearDemoCookies(event: H3Event) {
  const opts = baseCookieOptions();
  setCookie(event, DEMO_AUTH_COOKIE, '', { ...opts, httpOnly: true, maxAge: 0 });
  setCookie(event, DEMO_MODE_COOKIE, '', { ...opts, httpOnly: false, maxAge: 0 });
}

export async function deleteDemoUserData(userId: string) {
  await db.delete(habitEntries).where(eq(habitEntries.userId, userId)).run();
  await db.delete(habitConfigVersions).where(eq(habitConfigVersions.userId, userId)).run();
  await db.delete(dayHabits).where(eq(dayHabits.userId, userId)).run();
  await db.delete(days).where(eq(days.userId, userId)).run();
  await db.delete(habits).where(eq(habits.userId, userId)).run();
}

function futureExpiry() {
  return Date.now() + DEMO_SESSION_TTL_SECONDS * 1000;
}

async function getLatestDemoDay() {
  const latest = await db
    .select({ date: days.date })
    .from(days)
    .where(eq(days.userId, DEMO_BASE_USER_ID))
    .orderBy(desc(days.date))
    .limit(1)
    .get<{ date: string } | undefined>();
  return latest?.date ?? null;
}

export async function ensureDemoBaseFresh() {
  const todayKey = formatDateKey(new Date());
  const latest = await getLatestDemoDay();
  if (latest === todayKey) {
    return;
  }
  await seedDemoData(DEMO_BASE_USER_ID);
}

const summarySnippets = [
  'Focused build blocks and lighter meetings.',
  'Slow start but strong finish after lunch walk.',
  'Lots of context switching today.',
  'Travel errands dominated the morning.',
  'Quiet day with intentional pauses.',
  'Big progress on habit UI polish.',
  'Low energy, leaned on water + stretching.',
  'Felt balanced and steady overall.'
];

const diaryNotes = [
  'Started with a short journaling session, then blocked 3 hours for deep work. Afternoon energy dipped so I swapped in a walk and came back refreshed.',
  'Meetings stacked but I carved out pockets to review designs. Evening shutdown routine helped me drop lingering to-dos.',
  'Screen time crept up midweek so I added a Pomodoro for reading. Writing a few sentences here made the day feel closed out.',
  'Pushed most tasks to earlier slots so I could help family in the evening. Water intake stayed on track, even with the detour.',
  'Gave myself permission to log "neutral" today. Not every day needs a highlight reel, but I still captured two lines to remember it by.'
];

const moodPalette: Array<'green' | 'yellow' | 'red' | 'neutral'> = ['green', 'yellow', 'green', 'red', 'yellow'];
const weekPatterns: Array<'full' | 'partial' | 'empty' | 'mixed'> = ['full', 'partial', 'empty', 'mixed'];

function formatDateKey(date: Date) {
  // Build YYYY-MM-DD from local date parts to avoid TZ shifting into previous day
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function pseudoRandom(seed: string, salt = 0) {
  let hash = 0;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash * 31 + seed.charCodeAt(i) + salt) % 2147483647;
  }
  return (hash % 1000) / 999; // 0-1
}

function recentMonths(count: number) {
  const today = new Date();
  const months: Array<{ year: number; month: number }> = [];
  for (let i = count - 1; i >= 0; i--) {
    const date = new Date(today.getFullYear(), today.getMonth() - i, 1);
    months.push({ year: date.getFullYear(), month: date.getMonth() + 1 });
  }
  return months;
}

async function createHabitSet(userId: string, payloads: HabitCreateInput[]): Promise<Record<string, string>> {
  const map: Record<string, string> = {};
  for (const payload of payloads) {
    const created = await createHabit(userId, payload);
    if (created) {
      map[payload.title] = created.id;
    }
  }
  return map;
}

async function seedHabitEntries(userId: string, entries: Array<{ habitTitle: string; data: HabitEntryInput }>, lookup: Record<string, string>) {
  for (const entry of entries) {
    const habitId = lookup[entry.habitTitle];
    if (!habitId) continue;
    await createHabitEntry(userId, habitId, entry.data);
  }
}

async function seedDiaryData(userId: string, habitLookup: Record<string, string>) {
  const today = new Date();
  const months = recentMonths(2);
  const dayRows: Array<typeof days.$inferInsert> = [];
  const dayHabitRows: Array<typeof dayHabits.$inferInsert> = [];
  const measurementEntries: Array<{ habitTitle: string; data: HabitEntryInput }> = [];

  for (const { year, month } of months) {
    const daysInMonth = new Date(year, month, 0).getDate();
    for (let day = 1; day <= daysInMonth; day++) {
      const date = new Date(year, month - 1, day);
      if (date > today) break; // do not seed future days in current month

      const dateKey = formatDateKey(date);
      const weekIndex = Math.floor((day - 1) / 7);
      const pattern = weekPatterns[weekIndex % weekPatterns.length];
      if (pattern === 'empty') {
        continue; // whole week intentionally blank
      }

      if (pattern === 'partial' && day % 2 === 1) {
        continue;
      }

      const rand = pseudoRandom(dateKey);
      if (pattern === 'mixed' && rand < 0.32) {
        continue;
      }

      const summary = summarySnippets[Math.floor(rand * summarySnippets.length) % summarySnippets.length];
      const diaryChance = pseudoRandom(dateKey, 5);
      const diaryEntry = diaryChance > 0.6
        ? diaryNotes[Math.floor(diaryChance * diaryNotes.length) % diaryNotes.length]
        : null;
      const mood = moodPalette[(weekIndex + Math.floor(rand * 10)) % moodPalette.length];

      const completedIds: string[] = [];
      const deepWorkId = habitLookup['Deep Work Sprint'];
      const shutdownId = habitLookup['Evening Shutdown'];
      if (pattern === 'full') {
        if (deepWorkId) completedIds.push(deepWorkId);
        if (shutdownId) completedIds.push(shutdownId);
      } else if (pattern === 'partial') {
        if (day % 4 === 0 && shutdownId) {
          completedIds.push(shutdownId);
        } else if (deepWorkId) {
          completedIds.push(deepWorkId);
        }
      } else if (pattern === 'mixed') {
        if (rand > 0.45 && deepWorkId) completedIds.push(deepWorkId);
        if (rand > 0.7 && shutdownId) completedIds.push(shutdownId);
      }

      const hydrationValue = Math.round(1500 + pseudoRandom(dateKey, 7) * 900); // 1500-2400 ml
      if (habitLookup['Hydration Goal']) {
        measurementEntries.push({ habitTitle: 'Hydration Goal', data: { entryDate: dateKey, valueNumber: hydrationValue } });
        if (hydrationValue >= 2000) {
          completedIds.push(habitLookup['Hydration Goal']);
        }
      }

      const screenHours = Number((1.2 + pseudoRandom(dateKey, 9) * 2.6).toFixed(2)); // 1.2-3.8 hrs
      if (habitLookup['Screen Time Limit']) {
        measurementEntries.push({ habitTitle: 'Screen Time Limit', data: { entryDate: dateKey, valueNumber: screenHours } });
        if (screenHours <= 2.5) {
          completedIds.push(habitLookup['Screen Time Limit']);
        }
      }

      // Use midday UTC to avoid DST/TZ edge cases while keeping the date stable
      const [yy, mm, dd] = dateKey.split('-').map((s) => parseInt(s, 10));
      const timestamp = new Date(Date.UTC(yy, (mm ?? 1) - 1, dd ?? 1, 12, 0, 0)).toISOString();
      dayRows.push({
        date: dateKey,
        text: summary,
        diaryEntry,
        color: mood,
        createdAt: timestamp,
        updatedAt: timestamp,
        userId
      });

      const uniqueCompleted = Array.from(new Set(completedIds.filter(Boolean)));
      for (const habitId of uniqueCompleted) {
        dayHabitRows.push({ dayDate: dateKey, habitId, userId });
      }
    }
  }

  // Insert days with upsert semantics to be robust across repeated seeds
  for (const row of dayRows) {
    await db
      .insert(days)
      .values(row)
      .onConflictDoUpdate({
        target: [days.userId, days.date],
        set: {
          text: row.text,
          diaryEntry: row.diaryEntry ?? null,
          color: row.color,
          updatedAt: row.updatedAt,
        },
      })
      .run();
  }
  if (dayHabitRows.length) {
    const BATCH = 24; // keep param count modest for D1
    for (let i = 0; i < dayHabitRows.length; i += BATCH) {
      const batch = dayHabitRows.slice(i, i + BATCH);
      await db.insert(dayHabits).values(batch).run();
    }
  }

  return measurementEntries;
}

export async function seedDemoData(userId: string) {
  await deleteDemoUserData(userId);

  const startDate = new Date();
  startDate.setMonth(startDate.getMonth() - 1);
  startDate.setDate(1);
  const startDateKey = formatDateKey(startDate);

  const habitPayloads: HabitCreateInput[] = [
    {
      title: 'Deep Work Sprint',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'boolean',
        direction: 'at-least',
        boolean: { count: 1, interval: 1, unit: 'day' },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Evening Shutdown',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'boolean',
        direction: 'at-most',
        boolean: { count: 1, interval: 1, unit: 'day' },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Hydration Goal',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'measured',
        direction: 'at-least',
        measured: {
          category: 'volume',
          unit: 'ml',
          goalValue: 2000,
          goalUnit: 'ml',
          cadenceInterval: 1,
          cadenceUnit: 'day'
        },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    },
    {
      title: 'Screen Time Limit',
      missedEntryMode: 'neutral',
      startDate: startDateKey,
      config: {
        trackingMode: 'measured',
        direction: 'at-most',
        measured: {
          category: 'time',
          unit: 'hr',
          timeFormat: 'hours',
          goalValue: 2.5,
          goalUnit: 'hr',
          cadenceInterval: 1,
          cadenceUnit: 'day'
        },
        effectiveFrom: startDateKey,
        applyScope: 'future'
      }
    }
  ];

  const lookup = await createHabitSet(userId, habitPayloads);

  const measurementSeeds = await seedDiaryData(userId, lookup);
  await seedHabitEntries(userId, measurementSeeds, lookup);
}

export async function startDemoSession(event: H3Event) {
  await ensureDemoBaseFresh();
  const session: DemoSession = {
    uid: DEMO_BASE_USER_ID,
    issuedAt: Date.now(),
    expiresAt: futureExpiry(),
    version: 1
  };
  writeDemoCookies(event, session);
  return session;
}

export async function endDemoSession(event: H3Event, options: { deleteData?: boolean } = {}) {
  clearDemoCookies(event);
  return null;
}
