#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

function usage() {
  console.log(`Usage:
  node scripts/ui-check.mjs --base-url <url> --state-file <file> --out-dir <dir> [--headed]

Options:
  --base-url      Base URL for the running dev server (e.g. http://127.0.0.1:3000)
  --state-file    Playwright storage-state JSON file to reuse auth
  --out-dir       Output directory for failure artifacts
  --headed        Run with a visible browser (default: headless)
`);
}

function parseArgs(argv) {
  const out = {
    baseUrl: '',
    stateFile: '',
    outDir: '',
    headed: false
  };

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--headed') {
      out.headed = true;
      continue;
    }
    if (arg === '-h' || arg === '--help') {
      usage();
      process.exit(0);
    }
    if (arg === '--base-url') {
      out.baseUrl = argv[i + 1] || '';
      i += 1;
      continue;
    }
    if (arg === '--state-file') {
      out.stateFile = argv[i + 1] || '';
      i += 1;
      continue;
    }
    if (arg === '--out-dir') {
      out.outDir = argv[i + 1] || '';
      i += 1;
      continue;
    }

    console.error(`Unknown arg: ${arg}`);
    usage();
    process.exit(2);
  }

  if (!out.baseUrl || !out.stateFile || !out.outDir) {
    usage();
    process.exit(2);
  }

  return out;
}

function joinUrl(baseUrl, pathname) {
  return new URL(pathname, baseUrl).toString();
}

async function tryClickNav(page, name, urlRegex) {
  const rx = new RegExp(`^${name}$`, 'i');
  const link = page.getByRole('link', { name: rx }).first();
  const btn = page.getByRole('button', { name: rx }).first();

  try {
    await link.click({ timeout: 8000 });
  } catch {
    await btn.click({ timeout: 8000 });
  }

  await page.waitForURL(urlRegex, { timeout: 12000 });
}

async function writeFailureArtifacts(outDir, page, label, error) {
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const base = `ui-check-${label}-${stamp}`;

  await fs.mkdir(outDir, { recursive: true });

  const screenshotPath = path.join(outDir, `${base}.png`);
  const infoPath = path.join(outDir, `${base}.txt`);

  try {
    await page.screenshot({ path: screenshotPath, fullPage: true });
  } catch {
    // ignore
  }

  const url = (() => {
    try {
      return page.url();
    } catch {
      return '';
    }
  })();

  const details = [
    `url=${url}`,
    '',
    String(error?.stack || error)
  ].join('\n');

  await fs.writeFile(infoPath, details, 'utf8');

  return { screenshotPath, infoPath };
}
async function main() {
  const { baseUrl, stateFile, outDir, headed } = parseArgs(process.argv.slice(2));

  let chromium;
  try {
    // @playwright/test is the only required dependency (provides chromium API).
    ({ chromium } = await import('@playwright/test'));
  } catch (error) {
    console.error('Missing @playwright/test. Install with: pnpm add -D @playwright/test');
    throw error;
  }

  const browser = await chromium.launch({
    headless: !headed
  });
  const context = await browser.newContext({
    storageState: stateFile,
    viewport: { width: 1536, height: 768 }
  });
  const page = await context.newPage();

  try {
    // 1) Login page should always load.
    await page.goto(joinUrl(baseUrl, '/login'), { waitUntil: 'domcontentloaded', timeout: 20000 });
    await page.getByRole('button', { name: /sign in/i }).first().waitFor({ timeout: 15000 });

    // 2) App should load for an authenticated profile.
    await page.goto(joinUrl(baseUrl, '/app'), { waitUntil: 'domcontentloaded', timeout: 25000 });

    if (page.url().includes('/login')) {
      const err = new Error(
          `Not authenticated for UI check (redirected to /login).\n` +
          `Login once via ./scripts/agent pw-auth --login, then rerun: pnpm -s gate --ui-check --base-url <url>.\n` +
          `stateFile=${stateFile}`
      );
      err.code = 'AUTH_REQUIRED';
      throw err;
    }

    // Sidebar shell should render.
    await page.getByText('Views', { exact: true }).first().waitFor({ timeout: 20000 });

    // 3) Switch views.
    await tryClickNav(page, 'Habits', /\/app\/habits/);
    await tryClickNav(page, 'My Story', /\/app\/story/);
    await tryClickNav(page, 'Journal', /\/app\/journal/);

    // 4) Open a modal (Journal Search).
    await page.getByRole('button', { name: /^Search$/i }).first().click({ timeout: 12000 });
    await page.getByPlaceholder('Search Entries...').first().waitFor({ timeout: 12000 });

    // Close modal (best-effort).
    await page.keyboard.press('Escape').catch(() => {});

    console.log('OK: ui-check passed');
  } catch (error) {
    const { screenshotPath, infoPath } = await writeFailureArtifacts(outDir, page, 'fail', error);
    console.error('ERROR: ui-check failed');
    console.error(`Artifacts: ${screenshotPath}`);
    console.error(`Artifacts: ${infoPath}`);
    throw error;
  } finally {
    await context.close().catch(() => {});
    await browser.close().catch(() => {});
  }
}

main().catch(() => {
  process.exitCode = 1;
});
