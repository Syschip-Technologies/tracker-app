import fs from 'node:fs';
import path from 'node:path';

const ARTIFACTS_DIR = process.env.ARTIFACTS_DIR || '';
const BASE_URL = process.env.BASE_URL || '';
const UI_ROUTES = (process.env.UI_ROUTES || '/').split(',').map(s => s.trim()).filter(Boolean);
const PW_STORAGE_STATE = process.env.PW_STORAGE_STATE || '';

if (!ARTIFACTS_DIR) throw new Error('Missing ARTIFACTS_DIR');
if (!BASE_URL) throw new Error('Missing BASE_URL');

let chromium;
try {
  ({ chromium } = await import('@playwright/test'));
} catch (err) {
  console.error('Missing @playwright/test. Install with:');
  console.error('  pnpm add -D @playwright/test');
  console.error('  pnpm exec playwright install --with-deps');
  process.exit(1);
}

const safe = (s) => s.replace(/[^a-z0-9]+/gi, '_').replace(/^_+|_+$/g, '');

fs.mkdirSync(ARTIFACTS_DIR, { recursive: true });

const browser = await chromium.launch({ headless: true });
const context = await browser.newContext(
  PW_STORAGE_STATE && fs.existsSync(PW_STORAGE_STATE)
    ? { storageState: PW_STORAGE_STATE }
    : {}
);
const page = await context.newPage();

const viewports = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 390, height: 844 }
];

for (const vp of viewports) {
  await page.setViewportSize({ width: vp.width, height: vp.height });
  for (const route of UI_ROUTES) {
    const url = route.startsWith('http') ? route : `${BASE_URL}${route}`;
    const out = path.join(ARTIFACTS_DIR, `${vp.name}__${safe(route)}.png`);
    try {
      await page.goto(url, { waitUntil: 'networkidle' });
      await page.waitForTimeout(400);
      await page.screenshot({ path: out, fullPage: true });
      console.log(`wrote ${out}`);
    } catch (err) {
      console.error(`failed ${url}: ${String(err)}`);
    }
  }
}

await browser.close();
