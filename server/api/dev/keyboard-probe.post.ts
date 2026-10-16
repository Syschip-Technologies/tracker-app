import { createError, readBody } from 'h3';

// Temporary iOS keyboard diagnosis (app/plugins/dev-keyboard-probe.client.ts): appends the phone's focus and keyboard
// trace to _ops/artifacts/keyboard-probe.log. Development only; remove with the plugin once the cause is fixed.
export default defineEventHandler(async (event) => {
  if (process.env.NODE_ENV !== 'development') throw createError({ statusCode: 404, statusMessage: 'Not found' });
  const body = await readBody<{ lines?: unknown }>(event);
  const lines = Array.isArray(body?.lines) ? body.lines.filter((line): line is string => typeof line === 'string').slice(0, 200) : [];
  if (!lines.length) return { ok: true };
  const { appendFile, mkdir } = await import('node:fs/promises');
  await mkdir('_ops/artifacts', { recursive: true });
  await appendFile('_ops/artifacts/keyboard-probe.log', lines.map(line => line.slice(0, 2000)).join('\n') + '\n');
  return { ok: true };
});
