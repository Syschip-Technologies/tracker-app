#!/usr/bin/env node
// Web captures of a seeded demo account for the launch film (T0044): desktop stills at 1440 wide @2x, and
// phone-shell stand-ins (?mobileShell=1, 390 wide @3x) used only until the iPhone footage arrives.
// Usage (from the repo root, which provides @playwright/test):
//   node design/video/capture/web-capture.mjs --login rehearsal-archive --journal-date 2026-10-26 [--base-url https://preview.allmydays.co] [--out <dir>]
// Capture from the deployed preview (a production build): the local dev server adds dev-only controls.
// NEVER point it at the final "archive" account before its capture day: opening Home picks and freezes that day's
// resurfacing card and records history that penalises the 1-year card (server/db/repositories/home.ts).
process.env.PLAYWRIGHT_BROWSERS_PATH ??= `${process.env.HOME}/.cache/ms-playwright`;
const { chromium } = await import('@playwright/test');
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, arg, i, all) => (arg.startsWith('--') ? [...acc, [arg.slice(2), all[i + 1]]] : acc), []));
const login = args.login;
if (!login) throw new Error('--login <key> is required');
const allowFinal = process.env.ALLOW_FINAL_ACCOUNT === login;
if (['archive', 'beginning'].includes(login) && !allowFinal) throw new Error(`Refusing "${login}": set ALLOW_FINAL_ACCOUNT=${login} only on its capture day.`);
const base = (args['base-url'] ?? 'https://preview.allmydays.co').replace(/\/+$/, '');
const journalDate = args['journal-date'];
if (!/^\d{4}-\d{2}-\d{2}$/.test(journalDate ?? '')) throw new Error('--journal-date YYYY-MM-DD (the photo journal day to open) is required');
const out = args.out ?? `/home/myuser/projects/tracker-app/_ops/video/footage/${login}/web`;
mkdirSync(out, { recursive: true });
const creds = JSON.parse(readFileSync('/home/myuser/projects/tracker-app/_ops/demo/accounts.json', 'utf8'))[login];
if (!creds) throw new Error(`No credentials for ${login}`);

const browser = await chromium.launch();
async function session({ width, height, scale, mobile }) {
  const context = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'dark', isMobile: mobile, hasTouch: mobile, timezoneId: 'America/New_York', locale: 'en-US' });
  const page = await context.newPage();
  await page.goto(`${base}/login`, { waitUntil: 'load' });
  // Typed before hydration finishes, the form resets and submits nothing, so retry until the app opens.
  for (let attempt = 1; ; attempt++) {
    await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
    await page.waitForTimeout(2000);
    await page.locator('input[name="email"]').fill('');
    await page.locator('input[name="email"]').pressSequentially(creds.email, { delay: 10 });
    await page.locator('input[type="password"]').fill('');
    await page.locator('input[type="password"]').pressSequentially(creds.password, { delay: 10 });
    await page.locator('button[type="submit"]:visible').first().click();
    try { await page.waitForURL(/\/app(\/|\?|$)/, { timeout: 20000 }); break; } catch (error) { if (attempt >= 3) throw error; }
  }
  return { context, page };
}
async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => {});
  // Lazy images outside the viewport never load on their own, so the wait is capped.
  await page.evaluate(async () => {
    await document.fonts.ready;
    const pending = [...document.images].filter((img) => !img.complete).map((img) => new Promise((r) => { img.onload = img.onerror = r; }));
    await Promise.race([Promise.all(pending), new Promise((r) => setTimeout(r, 10000))]);
    // Media cards fetch signed URLs first, so wait until every on-screen photo has decoded (capped at 20 s).
    const visibleBlank = () => [...document.images].some((img) => {
      const r = img.getBoundingClientRect();
      return r.width > 40 && r.bottom > 0 && r.top < innerHeight && (!img.complete || img.naturalWidth === 0);
    });
    for (let t = 0; t < 40 && visibleBlank(); t++) await new Promise((r) => setTimeout(r, 500));
  });
  await page.waitForTimeout(1200);
}
async function shot(page, path, name, { full = false, query = '' } = {}) {
  await page.goto(`${base}${path}${query}`, { waitUntil: 'load' });
  await settle(page);
  if (full) {
    // Walk the page so lazy images and reveal animations load before the full-page capture.
    await page.evaluate(async () => {
      for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { window.scrollTo(0, y); await new Promise((r) => setTimeout(r, 250)); }
      window.scrollTo(0, 0);
    });
    await settle(page);
  }
  await page.screenshot({ path: join(out, `${name}.png`), fullPage: full });
  console.log(`captured ${name}`);
}

// A real scroll, recorded frame by frame (wheel input under the pointer, eased), encoded at 30 fps. Full-page
// screenshots can't stand in for scrolling: fixed bars (sidebar, bottom navigation) land mid-page.
async function scrollClip(page, path, name, { query = '', distance, seconds = 4, at }) {
  await page.goto(`${base}${path}${query}`, { waitUntil: 'load' });
  await settle(page);
  const vp = page.viewportSize();
  await page.mouse.move(at?.x ?? vp.width / 2, at?.y ?? vp.height / 2);
  const dir = join(out, `${name}-frames`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames = Math.round(seconds * 30);
  const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);
  let done = 0;
  for (let i = 0; i < frames; i++) {
    const target = Math.round(distance * ease((i + 1) / frames));
    if (target > done) { await page.mouse.wheel(0, target - done); done = target; }
    await page.waitForTimeout(40);
    await page.screenshot({ path: join(dir, `f${String(i).padStart(4, '0')}.png`) });
  }
  execFileSync('ffmpeg', ['-loglevel', 'error', '-y', '-framerate', '30', '-i', join(dir, 'f%04d.png'), '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-pix_fmt', 'yuv420p', join(out, `${name}.mp4`)]);
  rmSync(dir, { recursive: true, force: true });
  console.log(`captured ${name}.mp4`);
}

const desktop = await session({ width: 1440, height: 900, scale: 2, mobile: false });
await shot(desktop.page, '/app', 'desktop-home');
await shot(desktop.page, '/app/story', 'desktop-story');
await shot(desktop.page, '/app/story', 'desktop-story-full', { full: true });
await scrollClip(desktop.page, '/app/story', 'desktop-story-scroll', { distance: 1500, seconds: 5, at: { x: 560, y: 500 } });
await shot(desktop.page, '/app/journal', 'desktop-journal', { query: `?compose=home&modal=journal&date=${journalDate}` });
await desktop.context.close();

const phone = await session({ width: 390, height: 844, scale: 3, mobile: true });
for (const [path, name, extra] of [['/app', 'phone-home', ''], ['/app/story', 'phone-story', ''], ['/app/journal', 'phone-journal', `&date=${journalDate}&entry=page&tab=media`]]) {
  await shot(phone.page, path, name, { query: `?mobileShell=1${extra}` });
}
await shot(phone.page, '/app/story', 'phone-story-full', { full: true, query: '?mobileShell=1' });
await scrollClip(phone.page, '/app/story', 'phone-story-scroll', { query: '?mobileShell=1', distance: 1700, seconds: 5 });
await phone.context.close();
await browser.close();
