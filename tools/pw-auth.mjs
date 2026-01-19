import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const OUT = process.env.OUT;
const LOGIN_URL = process.env.LOGIN_URL;
const FORCE = process.env.PW_AUTH_FORCE === '1' || process.env.PW_AUTH_FORCE === 'true';

if (!OUT) throw new Error('Missing OUT');
if (!LOGIN_URL) throw new Error('Missing LOGIN_URL');

const baseOrigin = new URL(LOGIN_URL).origin;
const baseHost = new URL(LOGIN_URL).hostname;

function fileLooksValid(filePath) {
  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    if (!raw.trim()) return false;
    const json = JSON.parse(raw);
    return Array.isArray(json?.cookies);
  } catch {
    return false;
  }
}

function cookieMatchesHost(cookieDomain, host) {
  if (!cookieDomain) return false;
  const d = cookieDomain.startsWith('.') ? cookieDomain.slice(1) : cookieDomain;
  return host === d || host.endsWith(`.${d}`);
}

function cookieHeaderFromState(state) {
  const cookies = Array.isArray(state?.cookies) ? state.cookies : [];
  return cookies
    .filter((c) => cookieMatchesHost(c.domain, baseHost))
    .map((c) => `${c.name}=${c.value}`)
    .join('; ');
}

async function verifyWhoAmI(state) {
  const cookieHeader = cookieHeaderFromState(state);
  if (!cookieHeader) return { ok: false, user: null };

  const res = await fetch(`${baseOrigin}/api/dev/whoami`, { headers: { cookie: cookieHeader } });
  if (!res.ok) return { ok: false, user: null };

  const json = await res.json().catch(() => null);
  const user = json?.user ?? null;
  return { ok: Boolean(user?.id), user };
}

async function createInteractiveState() {
  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch {
    throw new Error('Missing @playwright/test. Run: pnpm add -D @playwright/test');
  }

  const rl = readline.createInterface({ input, output });
  const browser = await chromium.launch({ headless: false });
  const context = await browser.newContext();
  const page = await context.newPage();

  console.log(`Opening: ${LOGIN_URL}`);
  console.log('Log in in the opened browser window.');
  console.log(`Then press ENTER here to save auth state to: ${OUT}`);

  try {
    await page.goto(LOGIN_URL, { waitUntil: 'domcontentloaded' });
    await rl.question('');
    await context.storageState({ path: OUT });
  } finally {
    await browser.close().catch(() => {});
    rl.close();
  }

  const saved = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const verify = await verifyWhoAmI(saved);
  if (!verify.ok) {
    throw new Error('Saved auth state, but it does not authenticate (whoami returned null).');
  }
  return { state: saved, user: verify.user };
}

if (!FORCE && fs.existsSync(OUT) && fileLooksValid(OUT)) {
  const state = JSON.parse(fs.readFileSync(OUT, 'utf8'));
  const verify = await verifyWhoAmI(state);
  if (verify.ok) {
    console.log(`Auth state already exists: ${OUT}`);
    if (verify.user?.id) {
      console.log(`Authenticated as: ${verify.user.id}${verify.user.provider ? ` (${verify.user.provider})` : ''}`);
    }
    process.exit(0);
  }
  console.warn(`Auth state exists but is not authenticated; regenerating: ${OUT}`);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });

if (!process.env.DISPLAY || !process.stdin.isTTY || !process.stdout.isTTY) {
  console.error('pw-auth requires an interactive terminal and a GUI (DISPLAY).');
  console.error(`Run from your terminal: pnpm -s pw-auth`);
  console.error(`It will open: ${LOGIN_URL}`);
  console.error(`Then press ENTER to save auth state to: ${OUT}`);
  process.exit(1);
}

try {
  const { user } = await createInteractiveState();
  console.log(`Saved auth state to: ${OUT}`);
  if (user?.id) {
    console.log(`Authenticated as: ${user.id}${user.provider ? ` (${user.provider})` : ''}`);
  }
} catch (err) {
  console.error(String(err instanceof Error ? err.message : err));
  console.error('\nNo auth state written.');
  console.error('Rerun `pnpm -s pw-auth`, log in when the browser opens, then press ENTER to save.');
  process.exit(1);
}
