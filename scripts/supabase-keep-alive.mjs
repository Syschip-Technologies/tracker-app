#!/usr/bin/env node
// Keeps Free-plan Supabase projects from pausing by reading the one-row table from scripts/supabase/keep-alive.sql.
// SUPABASE_KEEP_ALIVE_TARGETS: one project per line, "<project URL> <publishable key>" (public values only).
const targets = String(process.env.SUPABASE_KEEP_ALIVE_TARGETS || '')
  .split('\n').map(line => line.trim().split(/\s+/)).filter(([url]) => url);
if (!targets.length) {
  console.error('[keep-alive] SUPABASE_KEEP_ALIVE_TARGETS is empty.');
  process.exit(1);
}

// One failing project must not skip the others; any failure fails the run so GitHub alerts.
for (const [url, key] of targets) {
  const host = new URL(url).host;
  const response = await fetch(new URL('/rest/v1/keep_alive?select=id', url), {
    headers: { apikey: key ?? '', authorization: `Bearer ${key ?? ''}` },
    signal: AbortSignal.timeout(30_000)
  }).catch(error => ({ ok: false, status: error.name }));
  const rows = response.ok ? await response.json().catch(() => null) : null;
  if (Array.isArray(rows) && rows.length === 1) console.log(`[keep-alive] ${host}: ok`);
  else {
    console.error(`[keep-alive] ${host}: failed (${response.status}${response.ok ? ', missing row' : ''}).`);
    process.exitCode = 1;
  }
}
