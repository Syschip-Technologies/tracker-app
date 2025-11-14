import { createHmac } from 'node:crypto';
import { getCookie, setCookie, type H3Event } from 'h3';
import { desc, eq } from 'drizzle-orm';
import { db } from '~~/server/database/client';
import { dayHabits, days, habitConfigVersions, habitEntries, habits } from '~~/server/database/schema';
import { DEMO_AUTH_COOKIE, DEMO_MODE_COOKIE, DEMO_SESSION_TTL_SECONDS } from '~~/lib/constants/demo';
import { createHabit } from '~~/server/database/repositories/habits';
import { fetchUserPreferences, upsertUserPreferences } from '~~/server/database/repositories/userPreferences';
import type { HabitCreateInput } from '~~/lib/domain/habits';

const DEMO_SECRET = process.env.DEMO_SESSION_SECRET || 'dev-demo-secret';
export const DEMO_BASE_USER_ID = 'demo-base-user';
const DEMO_CONTENT_VERSION = 3; // bump when content generation changes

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

export async function ensureDemoBaseFresh(force = false) {
  const todayKey = formatDateKey(new Date());
  const latest = await getLatestDemoDay();
  const prefs = await fetchUserPreferences(DEMO_BASE_USER_ID);
  const versionOk = (prefs.prefs as { demoInternalVersion?: number })?.demoInternalVersion === DEMO_CONTENT_VERSION;
  if (!force && latest === todayKey && versionOk) {
    return;
  }
  await seedDemoData(DEMO_BASE_USER_ID);
  await upsertUserPreferences(DEMO_BASE_USER_ID, { demoInternalVersion: DEMO_CONTENT_VERSION });
}

type DiaryMood = 'green' | 'yellow' | 'red' | 'neutral';

const diaryContent: Record<DiaryMood, { summaries: string[]; entries: string[]; diaryProbability: number }> = {
  green: {
    summaries: [
      'Crushed the morning sprint and still had juice for a sunset walk.',
      'Day felt light — win after win with room to breathe.',
      'Flow state most of the afternoon, even snuck in coffee with Sam.',
      'Cruised through tasks and wrapped early for a park hang.',
      'Kept promises to myself today and it actually felt easy.'
    ],
    entries: [
      'Stacked two deep-work blocks before lunch, then rewarded myself with a ridiculous playlist and a long walk. Future me owes present me for this momentum.',
      'Had this goofy grin all day — workouts landed, water bottle actually got refilled, and I even closed the laptop by 6. Who am I?',
      'Morning journaling + espresso hit the sweet spot. Said no to scope creep, yes to a mid-afternoon stretch, and wow that helped.',
      'Paired focus sprints with short chats, which somehow made everything more fun. Ended the night doodling ideas for tomorrow.',
      'Woke up early on purpose (!!) and it set the tone. Even the boring errands felt kind of cinematic.'
    ],
    diaryProbability: 0.75
  },
  yellow: {
    summaries: [
      'Decent vibes with a few potholes — nothing wild.',
      'Felt like a juggling act but I kept most balls airborne.',
      'Energy sat in the middle lane all day.',
      'Some sparkly bits, some foggy bits, pretty normal mix.',
      'Managed expectations and called it a draw.'
    ],
    entries: [
      'Meetings piled up but I found a 20-min pocket to reset. Writing this from the couch while leftovers heat up.',
      'Brain was chewy, so I kept tasks bite-sized. Not my flashiest day, but the list is shorter than it was this morning.',
      'Half the day felt like molasses, half like espresso. Calling it a technical win and queuing a movie.',
      'Treated myself to a mid-day latte after wrangling budgets. Small joys count. So does stretching, apparently.',
      'Lots of context switching, but I wrote down little wins in a sticky note stack so the day didn’t blur together.'
    ],
    diaryProbability: 0.6
  },
  red: {
    summaries: [
      'Rough around the edges, but I showed up anyway.',
      'Felt like walking through quicksand all day.',
      'Heavy brain, heavier eyelids. Survived though.',
      'Plans toppled like dominos, mood followed.',
      'High-friction day — taking the L and rebooting tomorrow.'
    ],
    entries: [
      'Couldn’t get traction, so I went minimalist: hydrate, eat, take a lap, repeat. Ending the night with tea and low expectations.',
      'Lots of interruptions plus low sleep = crunchy brain. Dumped the mess into this diary just to park it somewhere.',
      'Missed my workout, spilled coffee on the only clean hoodie, and still had to smile on Zoom. Logging off to regroup.',
      'Energy was a puddle. I cancelled non-critical stuff and curled up with a podcast. Sometimes that’s the win.',
      'Woke up anxious and it lingered. Wrote a quick gratitude list anyway to prove to myself I tried.'
    ],
    diaryProbability: 0.8
  },
  neutral: {
    summaries: [
      'Pretty mellow — nothing dramatic to report.',
      'Middle-of-the-road day with a calm finish.',
      'Not super charged, not super drained — just here.',
      'Clicked through tasks quietly and called it good.',
      'Background-music kind of day.'
    ],
    entries: [
      'Did the routine things and let the rest slide. Sometimes being average feels cozy.',
      'Kept it low-key: inbox zero, laundry folded, brain on airplane mode.',
      'Listened to rain + lo-fi while working. Mood stayed neutral, which counts as peace.',
      'Not buzzing with energy but not in a slump either. Ate well, stretched, journaled a little.',
      'Wrote a few lines about a dream, tidied my desk, and kind of floated through the day. It was fine.'
    ],
    diaryProbability: 0.45
  }
};

const moodPalette: DiaryMood[] = ['green', 'yellow', 'green', 'red', 'yellow'];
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

function pickFrom(list: string[], seed: string, salt = 0) {
  if (!list.length) return '';
  const idx = Math.floor(pseudoRandom(seed, salt) * list.length) % list.length;
  return list[idx];
}

// Additional lifestyle fragments to make entries feel personal and varied
const FACETS = {
  coworkers: ['Alex', 'Sam', 'Jordan', 'Lee', 'Taylor', 'Morgan', 'Riley', 'Casey'],
  places: ['the park', 'the little cafe', 'the gym', 'the balcony', 'the bookstore', 'the riverside path'],
  meals: ['ramen', 'a big salad', 'pasta', 'leftover curry', 'tacos', 'soup and toast'],
  workouts: ['a short run', 'yoga', 'a long walk', 'a quick lift session', 'cycling', 'stretching'],
  chores: ['laundry', 'groceries', 'tidying the desk', 'cleaning the kitchen', 'watering plants'],
  shows: ['a comfort show', 'a new sci‑fi episode', 'a cozy movie', 'a documentary'],
  family: ['called mom', 'texted my sibling', 'FaceTimed a friend', 'checked in with the group chat'],
  microTimes: ['before breakfast', 'around lunch', 'late afternoon', 'after dinner', 'at sunset', 'at dawn']
};

// Extra fragments for more human variety
const WORK = ['standup', '1:1', 'retro', 'roadmap review', 'code review', 'bug triage', 'deep work block'];
const TASKS = [
  'shipped a tiny hotfix',
  'cleaned up a noisy alert',
  'wrote a short spec',
  'pruned the backlog',
  'paired on a tricky test',
  'untangled a naming mess',
  'sketched a layout idea'
];
const LIFE = [
  'walked the dog',
  'watered the plants',
  'replied to a late text',
  'took a long shower',
  'finally folded laundry',
  'sat in the sun for five minutes'
];

function assembleSummary(mood: DiaryMood, dateKey: string, attempt = 0): string {
  const tone = diaryContent[mood] ?? diaryContent.neutral;
  const base = tone.summaries[(attempt + Math.floor(pseudoRandom(dateKey, 17) * tone.summaries.length)) % tone.summaries.length];
  const variant = Math.floor(pseudoRandom(dateKey, 30 + attempt) * 7);
  let tail = '';
  if (variant === 0) tail = `Had ${pickFrom(FACETS.meals, dateKey, 21)} ${pickFrom(FACETS.microTimes, dateKey, 26)}`;
  else if (variant === 1) tail = `Met ${pickFrom(FACETS.coworkers, dateKey, 22)} for a quick ${pickFrom(WORK, dateKey, 27)}`;
  else if (variant === 2) tail = `Ended with ${pickFrom(FACETS.workouts, dateKey, 23)}`;
  else if (variant === 3) tail = `Walked through ${pickFrom(FACETS.places, dateKey, 24)}`;
  else if (variant === 4) tail = `${pickFrom(FACETS.family, dateKey, 25)}`;
  else if (variant === 5) tail = `${pickFrom(TASKS, dateKey, 28)}`;
  else tail = `${pickFrom(LIFE, dateKey, 29)}`;
  return `${base} — ${tail}.`;
}

function assembleDiary(mood: DiaryMood, dateKey: string): string | null {
  const tone = diaryContent[mood] ?? diaryContent.neutral;
  const roll = pseudoRandom(dateKey, 41);
  if (roll >= tone.diaryProbability) return null;
  // Build 2–4 sentences mixing tone entries and lifestyle bits
  const sentences: string[] = [];
  const count = 2 + Math.floor(pseudoRandom(dateKey, 42) * 3); // 2-4
  for (let i = 0; i < count; i++) {
    const chooseLifestyle = pseudoRandom(dateKey, 50 + i) < 0.5;
    if (chooseLifestyle) {
      const options = [
        `Grabbed ${pickFrom(FACETS.meals, dateKey, 60 + i)} ${pickFrom(FACETS.microTimes, dateKey, 61 + i)} and took a breather at ${pickFrom(FACETS.places, dateKey, 62 + i)}.`,
        `Squeezed in ${pickFrom(FACETS.workouts, dateKey, 63 + i)} between ${pickFrom(WORK, dateKey, 64 + i)} and ${pickFrom(TASKS, dateKey, 65 + i)}.`,
        `Did ${pickFrom(FACETS.chores, dateKey, 66 + i)} and put on ${pickFrom(FACETS.shows, dateKey, 67 + i)} afterward.`,
        `${pickFrom(FACETS.family, dateKey, 68 + i)} which helped reset the mood.`,
      ];
      sentences.push(pickFrom(options, dateKey, 70 + i));
    } else {
      sentences.push(pickFrom(tone.entries, dateKey, 80 + i));
    }
  }
  return sentences.join(' ');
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

// Measurement entries are optional in demo. To keep startup
// fast and eliminate sporadic D1 insert edges, we skip them.
// If needed later, re‑enable with conflict-safe batching.
// Removed measurement entry seeding for demo base (no-op)

async function seedDiaryData(userId: string, habitLookup: Record<string, string>) {
  const today = new Date();
  const todayKeyLocal = formatDateKey(today);
  const months = recentMonths(2);
  const dayRows: Array<typeof days.$inferInsert> = [];
  const dayHabitRows: Array<typeof dayHabits.$inferInsert> = [];
  // Skipping measurementEntries in demo to reduce writes and failure surface

  const usedSummaries = new Set<string>();
  const usedEntries = new Set<string>();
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

      const mood = moodPalette[(weekIndex + Math.floor(rand * 10)) % moodPalette.length];
      // Ensure current day (today) stays empty to show live usage
      if (dateKey === todayKeyLocal) {
        const [yy, mm, dd] = dateKey.split('-').map((s) => parseInt(s, 10));
        const timestamp = new Date(Date.UTC(yy, (mm ?? 1) - 1, dd ?? 1, 12, 0, 0)).toISOString();
        dayRows.push({
          date: dateKey,
          text: '',
          diaryEntry: null,
          color: 'neutral',
          createdAt: timestamp,
          updatedAt: timestamp,
          userId
        });
        continue;
      }

      let summary = assembleSummary(mood, dateKey, 0);
      // Ensure per-month uniqueness of summary text
      if (usedSummaries.has(summary)) {
        // Try a few alternate constructions before giving up
        for (let i = 1; i <= 5; i++) {
          const candidate = assembleSummary(mood, dateKey, i);
          if (!usedSummaries.has(candidate)) { summary = candidate; break; }
        }
      }
      usedSummaries.add(summary);

      let diaryEntry = assembleDiary(mood, dateKey);
      if (diaryEntry && usedEntries.has(diaryEntry)) {
        // Tweak by adding an extra lifestyle sentence
        const extra = assembleDiary(mood, `${dateKey}-extra`);
        diaryEntry = extra ? `${diaryEntry} ${extra}` : diaryEntry;
      }
      if (diaryEntry) usedEntries.add(diaryEntry);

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
      // Measurement entries skipped; still mark completion token when goal met
      if (habitLookup['Hydration Goal'] && hydrationValue >= 2000) {
        completedIds.push(habitLookup['Hydration Goal']);
      }

      const screenHours = Number((1.2 + pseudoRandom(dateKey, 9) * 2.6).toFixed(2)); // 1.2-3.8 hrs
      if (habitLookup['Screen Time Limit'] && screenHours <= 2.5) {
        completedIds.push(habitLookup['Screen Time Limit']);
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

  return;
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

  await seedDiaryData(userId, lookup);
}

export async function startDemoSession(event: H3Event) {
  const q = getQuery(event) as { force?: string | boolean } | undefined;
  const force = String(q?.force ?? '').toLowerCase() === '1' || q?.force === true;
  await ensureDemoBaseFresh(force);
  const session: DemoSession = {
    uid: DEMO_BASE_USER_ID,
    issuedAt: Date.now(),
    expiresAt: futureExpiry(),
    version: 1
  };
  writeDemoCookies(event, session);
  return session;
}

export async function endDemoSession(event: H3Event) {
  clearDemoCookies(event);
  return null;
}
