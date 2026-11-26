#!/usr/bin/env node
// T0053 payment gateway test ledger: bundles scripts/gateway-test-runner.ts with the production
// Razorpay adapter and runs it. Usage: node scripts/gateway-test.mjs <link|report|refund|finish|invites> [options]; see the runner.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'gateway-test-'));
const output = join(temporaryDirectory, 'runner.mjs');
try {
  execFileSync(resolve(root, 'node_modules/.bin/esbuild'), [
    'scripts/gateway-test-runner.ts', '--bundle', '--platform=node', '--format=esm', '--target=node20',
    `--outfile=${output}`, '--log-level=error'
  ], { cwd: root, stdio: 'inherit' });
  const completed = spawnSync(process.execPath, [output, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: process.env });
  if (completed.error) throw completed.error;
  process.exitCode = completed.status ?? 1;
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
