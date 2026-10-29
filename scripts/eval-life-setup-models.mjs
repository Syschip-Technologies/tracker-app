#!/usr/bin/env node

// Bundle the TypeScript runner so this command invokes the exact production extraction owner.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '..');
const esbuildBinary = process.env.ALL_MY_DAYS_ESBUILD_BINARY || resolve(root, 'node_modules/.bin/esbuild');
const temporaryDirectory = mkdtempSync(join(tmpdir(), 'life-setup-eval-'));
const output = join(temporaryDirectory, 'runner.cjs');
try {
  execFileSync(esbuildBinary, [
    'scripts/eval-life-setup-models-runner.ts', '--bundle', '--platform=node', '--format=cjs', '--target=node20',
    `--outfile=${output}`, '--log-level=error'
  ], { cwd: root, stdio: 'inherit' });
  const completed = spawnSync(process.execPath, [output, ...process.argv.slice(2)], { cwd: root, stdio: 'inherit', env: process.env });
  if (completed.error) throw completed.error;
  process.exitCode = completed.status ?? 1;
} finally {
  rmSync(temporaryDirectory, { recursive: true, force: true });
}
