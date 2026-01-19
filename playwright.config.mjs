import fs from 'node:fs';
import path from 'node:path';

const PORT = process.env.PORT || '3101';
const BASE_URL = process.env.BASE_URL || `http://127.0.0.1:${PORT}`;

const storageState =
  process.env.PW_STORAGE_STATE && fs.existsSync(process.env.PW_STORAGE_STATE)
    ? process.env.PW_STORAGE_STATE
    : undefined;

const outputDir = process.env.PW_OUTPUT_DIR || path.join('artifacts', 'playwright', 'out');
const reportDir = process.env.PW_REPORT_DIR || path.join('artifacts', 'playwright', 'report');

export default {
  testDir: './tests/e2e',
  timeout: 30_000,
  fullyParallel: true,
  retries: 1,
  reporter: [['html', { outputFolder: reportDir, open: 'never' }], ['line']],
  outputDir,
  use: {
    baseURL: BASE_URL,
    storageState,
    trace: process.env.PW_TRACE ? 'retain-on-failure' : 'off',
    screenshot: 'only-on-failure',
    video: 'off'
  },
  webServer: {
    command: `pnpm -s dev --host 127.0.0.1 --port ${PORT}`,
    url: `${BASE_URL}/login`,
    reuseExistingServer: true,
    timeout: 120_000
  }
};
