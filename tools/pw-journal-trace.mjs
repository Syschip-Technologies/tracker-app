#!/usr/bin/env node

import fs from 'node:fs/promises';
import path from 'node:path';
import process from 'node:process';

function usage() {
  console.log(`Usage:
  node tools/pw-journal-trace.mjs --base-url <url> --profile-dir <dir> --out-dir <dir> [--headed]

Purpose:
  Run a small Journal interaction flow while saving:
    - a Playwright trace (replayable)
    - storageState (cookies/localStorage snapshot)
    - a screenshot (quick visual reference)

Options:
  --base-url      Base URL for the running dev server (e.g. http://127.0.0.1:3000)
  --profile-dir   Playwright userDataDir (shared profile) to reuse auth
  --out-dir       Output directory for artifacts
  --headed        Run with a visible browser (default: headless)
`);
}

function parseArgs(argv) {
  const out = {
    baseUrl: '',
    profileDir: '',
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
    if (arg === '--profile-dir') {
      out.profileDir = argv[i + 1] || '';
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

  if (!out.baseUrl || !out.profileDir || !out.outDir) {
    usage();
    process.exit(2);
  }

  return out;
}

function joinUrl(baseUrl, pathname) {
  return new URL(pathname, baseUrl).toString();
}

async function main() {
  const { baseUrl, profileDir, outDir, headed } = parseArgs(process.argv.slice(2));

  let chromium;
  try {
    ({ chromium } = await import('@playwright/test'));
  } catch (error) {
    console.error('Missing @playwright/test. Install with: pnpm add -D @playwright/test');
    throw error;
  }

  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  await fs.mkdir(outDir, { recursive: true });

  const tracePath = path.join(outDir, `journal-trace-${stamp}.zip`);
  const statePath = path.join(outDir, `journal-storageState-${stamp}.json`);
  const screenshotPath = path.join(outDir, `journal-modal-${stamp}.png`);
  let screenshotOk = false;

  const context = await chromium.launchPersistentContext(profileDir, {
    headless: !headed,
    viewport: { width: 1536, height: 768 }
  });

  const page = context.pages()[0] ?? (await context.newPage());

  await context.tracing.start({ screenshots: true, snapshots: true, sources: false });

  try {
    await page.goto(joinUrl(baseUrl, '/app/journal'), { waitUntil: 'domcontentloaded', timeout: 25000 });

    if (page.url().includes('/login')) {
      const err = new Error(
        `Not authenticated (redirected to /login).\n` +
          `Login once using the shared profile dir, then rerun.\n` +
          `profileDir=${profileDir}`
      );
      err.code = 'AUTH_REQUIRED';
      throw err;
    }

    // Wait for the Journal view to become interactive.
    await page.getByRole('button', { name: /^Search$/i }).first().waitFor({ timeout: 25000 });

    // Open a journal day (non-destructive). Prefer a robust selector over "today" heuristics.
    const firstCard = page.locator('.journal-card').first();
    await firstCard.waitFor({ timeout: 25000 });
    // Cards animate on hover (translate/transition), which can trip Playwright's "stable" check.
    // Use force to keep this flow robust.
    await firstCard.click({ timeout: 15000, force: true });

    // Confirm the modal is open by waiting for stable placeholders.
    await page.getByPlaceholder('How was your day in a few words...').first().waitFor({ timeout: 15000 });
    await page.getByPlaceholder('Write your full journal entry here... You can use **markdown** for formatting.').first().waitFor({ timeout: 15000 });

    // Prefer capturing the modal only (faster + avoids very long pages).
    try {
      const dialog = page.locator('[role="dialog"]').first();
      await dialog.waitFor({ timeout: 15000 });
      await dialog.screenshot({ path: screenshotPath, timeout: 60000, animations: 'disabled' });
      screenshotOk = true;
    } catch {
      // Best-effort fallback: still attempt a viewport screenshot (but don't fail the whole run).
      try {
        await page.screenshot({ path: screenshotPath, fullPage: false, timeout: 60000, animations: 'disabled' });
        screenshotOk = true;
      } catch {
        console.warn('WARN: screenshot failed (continuing without screenshot)');
      }
    }
    await context.storageState({ path: statePath });
    await context.tracing.stop({ path: tracePath });

    console.log('OK: journal trace flow complete');
    console.log(`TRACE: ${tracePath}`);
    console.log(`STATE: ${statePath}`);
    if (screenshotOk) {
      console.log(`SHOT:  ${screenshotPath}`);
    } else {
      console.log('SHOT:  (skipped)');
    }
  } catch (error) {
    // Still try to save a trace on failure.
    try {
      await context.tracing.stop({ path: tracePath });
      console.error(`TRACE (partial): ${tracePath}`);
    } catch {
      // ignore
    }
    throw error;
  } finally {
    await context.close().catch(() => {});
  }
}

main().catch((err) => {
  console.error(String(err?.stack || err));
  process.exitCode = 1;
});
