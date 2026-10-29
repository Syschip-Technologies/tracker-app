/** Reads a deployment variable or secret. On Cloudflare Workers, vars and secrets live on the
 * Worker env (exposed by Nitro as `globalThis.__env__` for requests and cron alike), not
 * `process.env`; tests and local dev use `process.env`. */
export function runtimeEnv(name: string): string {
  const fromProcess = process.env[name];
  if (fromProcess !== undefined && fromProcess !== '') return String(fromProcess).trim();
  const fromWorker = (globalThis as { __env__?: Record<string, unknown> }).__env__?.[name];
  return typeof fromWorker === 'string' ? fromWorker.trim() : '';
}
