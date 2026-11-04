#!/usr/bin/env node
// Life Setup capture for the launch film (T0044; owner, 2026-11-04: the browser phone shell replaces the iPhone
// recording for this shot in the film; the App Store cut still needs native footage). Types the Clara script into the
// first-run Life Setup (Write tab) on ?mobileShell=1 at 390 wide @3x, records real frames through Chrome's screencast,
// checks the draft has no blocking warnings, adds it, then records the resulting My Story.
// Usage (from the repo root): node design/video/capture/life-setup-capture.mjs --login rehearsal-empty [--commit]
//   [--base-url https://preview.allmydays.co] [--out <dir>]
// Without --commit it stops at the review (nothing is saved; the draft is discarded). The final "beginning" account is
// one-shot (Life Setup runs once per empty Story): ALLOW_FINAL_ACCOUNT=beginning, and rehearse first.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= `${process.env.HOME}/.cache/ms-playwright`;
const { chromium } = await import('@playwright/test');
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(`--${name}`);
const opt = (name) => { const i = argv.indexOf(`--${name}`); return i >= 0 ? argv[i + 1] : undefined; };
const login = opt('login');
if (!login) throw new Error('--login <key> is required');
if (['archive', 'beginning'].includes(login) && process.env.ALLOW_FINAL_ACCOUNT !== login) {
  throw new Error(`Refusing "${login}": set ALLOW_FINAL_ACCOUNT=${login} after a clean rehearsal.`);
}
const commit = flag('commit');
const base = (opt('base-url') ?? 'https://preview.allmydays.co').replace(/\/+$/, '');
const out = opt('out') ?? `/home/myuser/projects/tracker-app/_ops/video/footage/${login}/web`;
mkdirSync(out, { recursive: true });
const creds = JSON.parse(readFileSync('/home/myuser/projects/tracker-app/_ops/demo/accounts.json', 'utf8'))[login];
if (!creds) throw new Error(`No credentials for ${login}`);
const BIRTH_DATE = '17-04-2000';
const SCRIPT = readFileSync(new URL('./life-setup-script.txt', import.meta.url), 'utf8').trim().replace(/\s+/g, ' ');

const browser = await chromium.launch();
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark', isMobile: true, hasTouch: true, timezoneId: 'America/New_York', locale: 'en-US' });
const page = await context.newPage();


async function signIn() {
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
}

// Chrome sends a frame only when the screen changes; each frame lasts until the next one.
function recorder(name) {
  const dir = join(out, `.${name}-frames`);
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const frames = [];
  let cdp;
  return {
    async start() {
      cdp = await context.newCDPSession(page);
      cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
        const file = join(dir, `${String(frames.length).padStart(5, '0')}.jpg`);
        writeFileSync(file, Buffer.from(data, 'base64'));
        frames.push({ file, t: metadata.timestamp });
        cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
      });
      await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95, maxWidth: 1170, maxHeight: 2532, everyNthFrame: 1 });
    },
    async stop(tailSeconds = 1) {
      await cdp.send('Page.stopScreencast').catch(() => {});
      await cdp.detach().catch(() => {});
      if (frames.length < 2) throw new Error(`${name}: no frames recorded`);
      const list = frames.map((f, i) => `file '${f.file}'\nduration ${Math.max(1 / 60, (frames[i + 1]?.t ?? f.t + tailSeconds) - f.t).toFixed(4)}`);
      writeFileSync(join(dir, 'list.txt'), `${list.join('\n')}\nfile '${frames.at(-1).file}'\n`);
      const target = join(out, `${name}.mp4`);
      execFileSync('ffmpeg', ['-y', '-v', 'error', '-f', 'concat', '-safe', '0', '-i', join(dir, 'list.txt'),
        '-vf', 'scale=1170:2532:flags=lanczos,fps=30,format=yuv420p', '-c:v', 'libx264', '-crf', '16', '-preset', 'slow', '-movflags', '+faststart', target]);
      rmSync(dir, { recursive: true, force: true });
      console.log(`recorded ${name}.mp4 (${frames.length} frames, ${(frames.at(-1).t - frames[0].t + tailSeconds).toFixed(1)} s)`);
    }
  };
}

async function smoothScroll(distance, ms) {
  await page.mouse.move(195, 480);
  const steps = Math.round(ms / 16);
  let done = 0;
  for (let i = 1; i <= steps; i++) {
    const eased = 0.5 - Math.cos(Math.PI * (i / steps)) / 2;
    const next = Math.round(distance * eased);
    await page.mouse.wheel(0, next - done);
    done = next;
    await page.waitForTimeout(16);
  }
}

async function main() {
  await signIn();
  await page.goto(`${base}/app/welcome?mobileShell=1`, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.getByRole('button', { name: /Start my story/i }).waitFor({ timeout: 20000 });
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);

  const setup = recorder('life-setup');
  await setup.start();
  await page.waitForTimeout(2500);
  await page.getByRole('button', { name: /Start my story/i }).click();
  await page.locator('button:visible', { hasText: /^\s*Write\s*$/ }).waitFor({ timeout: 20000 });
  await page.waitForTimeout(1500);

  const dateInput = page.locator('input[aria-label="Select your birth date"]');
  if (flag('retype-birth') || !(await page.locator('button:visible', { hasText: BIRTH_DATE }).count())) {
    // The field shows a label over a read-only input; tapping the label switches it to typing.
    await page.locator('button:visible', { hasText: /^\s*(\d{2}-\d{2}-\d{4}|dd-mm-yyyy)\s*$/ }).first().click();
    await page.waitForTimeout(400);
    await dateInput.fill('');
    await dateInput.pressSequentially(BIRTH_DATE, { delay: 90 });
    await page.keyboard.press('Enter');
    await page.waitForTimeout(800);
    if (!(await page.locator('button:visible', { hasText: BIRTH_DATE }).count())) throw new Error('Birth date did not take');
  }
  await page.locator('button:visible', { hasText: /^\s*Write\s*$/ }).click();
  const text = page.locator('textarea:visible').first();
  await text.waitFor({ timeout: 10000 });
  await page.waitForTimeout(800);
  await text.click();
  await text.pressSequentially(SCRIPT, { delay: 22 });
  await page.keyboard.press('Escape').catch(() => {});
  await page.waitForTimeout(1500);
  await page.getByRole('button', { name: /Create draft/i }).click();

  const add = page.getByRole('button', { name: /^Add \d+ items?$/ });
  await add.waitFor({ timeout: 120000 });
  await page.waitForTimeout(2500);
  const warnings = await page.getByText(/Add a date or exclude|Choose whether this phase|conflicts with other|duplicates another|Correct this date/).count();
  const label = (await add.innerText()).trim();
  console.log(`review: "${label}", warnings: ${warnings}`);
  await page.screenshot({ path: join(out, 'life-setup-review.png') });
  await smoothScroll(900, 4500);
  await page.waitForTimeout(1200);
  await smoothScroll(-900, 2500);
  await page.waitForTimeout(1500);

  if (!commit || warnings) {
    await setup.stop(0.5);
    if (warnings) console.log('Warnings in the review: not adding. Fix the script and rehearse again.');
    // Leave nothing behind: close asks "save for later or discard", then confirms the discard.
    await page.getByRole('button', { name: 'Close story setup' }).click();
    for (let i = 0; i < 2; i++) {
      const discard = page.locator('button:visible', { hasText: /^\s*Discard draft\s*$/ }).last();
      if (await discard.isVisible({ timeout: 5000 }).catch(() => false)) { await discard.click(); await page.waitForTimeout(800); }
    }
    await page.waitForTimeout(2000);
    await browser.close();
    return warnings ? 2 : 0;
  }

  await add.click();
  await page.waitForURL(/\/app\/story/, { timeout: 60000 });
  await page.waitForTimeout(1500);
  await setup.stop(0.5);

  // The app leaves the preview shell on that navigation, so the result is recorded separately in the shell.
  await page.goto(`${base}/app/story?mobileShell=1`, { waitUntil: 'load' });
  await page.waitForLoadState('networkidle', { timeout: 15000 }).catch(() => {});
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(2500);
  await page.screenshot({ path: join(out, 'life-setup-story.png') });
  const story = recorder('life-setup-story');
  await story.start();
  await page.waitForTimeout(2000);
  await smoothScroll(1300, 6000);
  await page.waitForTimeout(2000);
  await story.stop(0.5);
  await browser.close();
  return 0;
}

try {
  process.exitCode = await main();
} catch (error) {
  await page.screenshot({ path: join(out, 'life-setup-failure.png') }).catch(() => {});
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser.close().catch(() => {});
}
