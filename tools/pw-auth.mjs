import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const OUT = process.env.OUT;
const LOGIN_URL = process.env.LOGIN_URL;
const AUTH_EMAIL = process.env.PW_AUTH_EMAIL || '';
const AUTH_PASSWORD = process.env.PW_AUTH_PASSWORD || '';
const FORCE_HEADLESS = process.env.PW_AUTH_HEADLESS === '1' || process.env.PW_AUTH_HEADLESS === 'true';
const FORCE_HEADED = process.env.PW_AUTH_HEADED === '1' || process.env.PW_AUTH_HEADED === 'true';

if (!OUT) throw new Error('Missing OUT');
if (!LOGIN_URL) throw new Error('Missing LOGIN_URL');

let chromium;
try {
  ({ chromium } = await import('@playwright/test'));
} catch (err) {
  console.error('Missing @playwright/test. Install with:');
  console.error('  pnpm add -D @playwright/test');
  console.error('  pnpm exec playwright install --with-deps');
  process.exit(1);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });

const headless = FORCE_HEADED
  ? false
  : FORCE_HEADLESS
    ? true
    : !process.env.DISPLAY;

const rl = readline.createInterface({ input, output });
const browser = await chromium.launch({ headless });
const context = await browser.newContext();
const page = await context.newPage();

console.log(`Opening: ${LOGIN_URL}`);
await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });

if (AUTH_EMAIL && AUTH_PASSWORD) {
  console.log('\nSigning in via PW_AUTH_EMAIL/PW_AUTH_PASSWORD...');
  await page.getByLabel('Email').fill(AUTH_EMAIL);
  await page.getByLabel('Password').fill(AUTH_PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL('**/app**', { timeout: 60_000 });
} else if (headless) {
  console.error('\nCannot perform manual login in headless mode.');
  console.error('Provide credentials via:');
  console.error('  PW_AUTH_EMAIL=... PW_AUTH_PASSWORD=... pnpm -s pw-auth');
  console.error('Or force headed mode (requires a working display):');
  console.error('  PW_AUTH_HEADED=1 pnpm -s pw-auth');
  await browser.close();
  rl.close();
  process.exit(1);
} else {
  console.log('\n1) Log in manually in the opened browser window.');
  console.log('2) Navigate to an authenticated page if needed.');
  await rl.question("\nPress ENTER here once you're fully logged in... ");
}

await context.storageState({ path: OUT });
console.log(`\nSaved storageState to: ${OUT}`);

await browser.close();
rl.close();
