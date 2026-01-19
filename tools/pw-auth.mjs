import fs from 'node:fs';
import path from 'node:path';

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

async function startDemoSessionViaApi() {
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

  const cookieHeader = cookies.map((c) => `${c.name}=${c.value}`).join('; ');
  const verify = await fetch(`${baseOrigin}/api/demo/session`, { headers: { cookie: cookieHeader } });
  if (!verify.ok) {
    throw new Error(`Demo session verification failed: ${verify.status} ${verify.statusText}`);
  }

  return cookies;
}

if (!FORCE && fs.existsSync(OUT) && fileLooksValid(OUT)) {
  console.log(`Auth state already exists: ${OUT}`);
  process.exit(0);
}

fs.mkdirSync(path.dirname(OUT), { recursive: true });

try {
  console.log(`Creating auth state via demo cookies from: ${baseOrigin}`);
  const cookies = await startDemoSessionViaApi();
  const state = { cookies, origins: [] };
  fs.writeFileSync(OUT, JSON.stringify(state, null, 2) + '\n', 'utf8');
  console.log(`Saved auth state to: ${OUT}`);
} catch (err) {
  console.error(String(err instanceof Error ? err.message : err));
  console.error('\nNo auth state written.');
  console.error('To create one manually:');
  console.error(`- Run the app and sign in in your browser at: ${LOGIN_URL}`);
  console.error(`- Then rerun with env vars set (on a machine with a GUI):`);
  console.error('    PW_AUTH_EMAIL=... PW_AUTH_PASSWORD=... PW_AUTH_HEADED=1 pnpm -s pw-auth');
  process.exit(1);
}

