#!/usr/bin/env node
// Life Setup capture for the launch film (T0044; owner, 2026-11-04: the browser phone shell replaces the iPhone
// recording for this shot in the film; the App Store cut still needs native footage). Types the Clara script into the
// first-run Life Setup (Write tab), or with --record speaks it (a narration WAV played into Chrome's fake microphone, so
// the app records and processes real audio), on ?mobileShell=1 at 390 wide @3x, records real frames through Chrome's screencast,
// checks the structured draft has no issues and every proposal is selected, adds it, then records the resulting My Story.
// Usage (from the repo root): node design/video/capture/life-setup-capture.mjs --login rehearsal-empty [--commit] [--script <file>]
//   [--record <narration.wav>] [--base-url https://preview.allmydays.co] [--out <dir>]
// The WAV must be 16-bit PCM; Chrome starts it when the app opens the microphone and plays it once.
// Without --commit it stops at the review (nothing is saved; the draft is discarded). The final "beginning" account is
// one-shot (Life Setup runs once per empty Story): ALLOW_FINAL_ACCOUNT=beginning, and rehearse first.
process.env.PLAYWRIGHT_BROWSERS_PATH ??= `${process.env.HOME}/.cache/ms-playwright`;
const { chromium } = await import('@playwright/test');
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { parseEnv } from 'node:util';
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
const RECORD = opt('record');
const SCRIPT = readFileSync(opt('script') ?? new URL('./life-setup-script.txt', import.meta.url), 'utf8').trim().replace(/\s+/g, ' ');

const browser = await chromium.launch(RECORD
  ? { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${RECORD}%noloop`] }
  : {});
const context = await browser.newContext({ ...(RECORD ? { permissions: ['microphone'] } : {}), viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, colorScheme: 'dark', isMobile: true, hasTouch: true, timezoneId: 'America/New_York', locale: 'en-US' });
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

// Any issue on the draft or a proposal, or an unselected proposal, stops the capture before Add (fails closed).
// Reads the structured draft through the API as the same user, so no warning wording can slip past.
async function draftProblems() {
  try {
    const env = {};
    for (const file of ['.env', '.env.local']) {
      try { Object.assign(env, parseEnv(readFileSync(file, 'utf8'))); } catch {}
    }
    const auth = await (await fetch(`${env.SUPABASE_URL.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`, {
      method: 'POST', headers: { apikey: env.SUPABASE_KEY, 'content-type': 'application/json' }, body: JSON.stringify(creds)
    })).json();
    const headers = { authorization: `Bearer ${auth.access_token}` };
    const caps = await (await fetch(`${base}/api/story/ingestions/capabilities`, { headers })).json();
    if (!caps.activeDraft) return ['no active draft found'];
    const draft = await (await fetch(`${base}/api/story/ingestions/${caps.activeDraft.id}`, { headers })).json();
    const items = draft.items ?? [];
    const problems = [
      ...(draft.issues ?? []).map((issue) => `draft: ${issue}`),
      ...items.filter((item) => item.issues?.length).map((item) => `${item.kind} "${item.title}": ${item.issues.join(', ')}`)
    ];
    const selected = (await page.getByText(/^\s*\d+\/\d+ selected\s*$/).first().innerText()).match(/(\d+)\/(\d+)/);
    if (!items.length) problems.push('no proposals');
    if (!selected || selected[1] !== selected[2] || Number(selected[2]) !== items.length) problems.push(`selection ${selected?.[0]} of ${items.length} proposals`);
    return problems;
  } catch (error) {
    return [`draft check failed: ${error.message}`];
  }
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
  if (RECORD) {
    const seconds = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', RECORD]).toString());
    await page.getByRole('radio', { name: 'Record' }).click();
    await page.waitForTimeout(800);
    await page.locator('button:visible', { hasText: /^\s*Record\s*$/ }).last().click();
    await page.locator('button:visible', { hasText: /^\s*Stop\s*$/ }).waitFor({ timeout: 10000 });
    await page.waitForTimeout(seconds * 1000 + 500);
    await page.locator('button:visible', { hasText: /^\s*Stop\s*$/ }).click();
    await page.locator('audio').waitFor({ state: 'attached', timeout: 10000 });
    await page.waitForTimeout(1500);
  } else {
    await page.locator('button:visible', { hasText: /^\s*Write\s*$/ }).click();
    const text = page.locator('textarea:visible').first();
    await text.waitFor({ timeout: 10000 });
    await page.waitForTimeout(800);
    await text.click();
    await text.pressSequentially(SCRIPT, { delay: 22 });
    await page.keyboard.press('Escape').catch(() => {});
    await page.waitForTimeout(1500);
  }
  await page.getByRole('button', { name: /Create draft/i }).click();

  const add = page.getByRole('button', { name: /^Add \d+ items?$/ });
  await add.waitFor({ timeout: 120000 });
  await page.waitForTimeout(2500);
  const problems = await draftProblems();
  const warnings = problems.length;
  console.log(`review: "${(await add.innerText()).trim()}"${warnings ? `, problems:\n  ${problems.join('\n  ')}` : ', clean'}`);
  await page.screenshot({ path: join(out, 'life-setup-review.png') });
  await smoothScroll(900, 4500);
  await page.waitForTimeout(1200);
  await smoothScroll(-900, 2500);
  await page.waitForTimeout(1500);

  if (!commit || warnings) {
    await setup.stop(0.5);
    if (warnings) console.log('The draft is not clean: not adding. Run again (the extraction varies) or fix the script.');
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
