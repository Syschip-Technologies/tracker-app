import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline/promises';
import { stdin as input, stdout as output } from 'node:process';

const OUT = process.env.OUT;
const LOGIN_URL = process.env.LOGIN_URL;
const FORCE = process.env.PW_AUTH_FORCE === '1' || process.env.PW_AUTH_FORCE === 'true';
const MODE = (process.env.PW_AUTH_MODE || 'auto').toLowerCase(); // auto | interactive | demo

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

function parseSetCookie(header) {
  const parts = header.split(';').map((part) => part.trim()).filter(Boolean);
  const [nameValue, ...attrs] = parts;
  const eqIdx = nameValue.indexOf('=');
  if (eqIdx <= 0) return null;

  const name = nameValue.slice(0, eqIdx);
  const value = nameValue.slice(eqIdx + 1);

  const cookie = {
    name,
    value,
    domain: baseHost,
    path: '/',
    expires: -1,
    httpOnly: false,
    secure: false,
    sameSite: 'Lax'
  };

  for (const attr of attrs) {
    const [rawKey, rawVal] = attr.split('=');
    const key = rawKey.toLowerCase();
    const val = rawVal?.trim();

    if (key === 'domain' && val) cookie.domain = val.startsWith('.') ? val.slice(1) : val;
    else if (key === 'path' && val) cookie.path = val;
    else if (key === 'max-age' && val && Number.isFinite(Number(val))) {
      cookie.expires = Math.floor(Date.now() / 1000) + Number(val);
    } else if (key === 'expires' && val) {
      const ms = Date.parse(val);
      if (!Number.isNaN(ms)) cookie.expires = Math.floor(ms / 1000);
    } else if (key === 'httponly') cookie.httpOnly = true;
    else if (key === 'secure') cookie.secure = true;
    else if (key === 'samesite' && val) {
      const normalized = val.toLowerCase();
      cookie.sameSite = normalized === 'strict' ? 'Strict' : normalized === 'none' ? 'None' : 'Lax';
    }
  }

  return cookie;
}

async function createDemoState() {
  const res = await fetch(`${baseOrigin}/api/demo/start`, { method: 'POST' });
  if (!res.ok) {
    const body = await res.text().catch(() => '');
    throw new Error(`Demo start failed: ${res.status} ${res.statusText}${body ? `\n${body}` : ''}`);
  }

  const setCookies = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const cookies = setCookies.map(parseSetCookie).filter(Boolean);
  if (cookies.length === 0) {
    throw new Error('Demo start returned no Set-Cookie headers.');
  }

  const state = { cookies, origins: [] };
  const verify = await verifyWhoAmI(state);
  if (!verify.ok) {
    throw new Error('Demo cookies did not authenticate (whoami returned null).');
  }
  return state;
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

function resolveMode() {
  if (MODE === 'interactive' || MODE === 'demo') return MODE;
  const interactiveOk = Boolean(process.env.DISPLAY) && Boolean(process.stdin.isTTY) && Boolean(process.stdout.isTTY);
  return interactiveOk ? 'interactive' : 'demo';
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

try {
  const resolvedMode = resolveMode();
  if (resolvedMode === 'demo') {
    console.log(`Creating auth state via demo cookies from: ${baseOrigin}`);
    const state = await createDemoState();
    fs.writeFileSync(OUT, JSON.stringify(state, null, 2) + '\n', 'utf8');
    console.log(`Saved auth state to: ${OUT}`);
  } else {
    const { user } = await createInteractiveState();
    console.log(`Saved auth state to: ${OUT}`);
    if (user?.id) {
      console.log(`Authenticated as: ${user.id}${user.provider ? ` (${user.provider})` : ''}`);
    }
  }
} catch (err) {
  console.error(String(err instanceof Error ? err.message : err));
  console.error('\nNo auth state written.');
  console.error('Rerun `pnpm -s pw-auth`, log in when the browser opens, then press ENTER to save.');
  console.error('If you need a non-interactive demo state, run: PW_AUTH_MODE=demo pnpm -s pw-auth');
  process.exit(1);
}

