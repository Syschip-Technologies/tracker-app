#!/usr/bin/env node
// Renews the Apple client secret that Supabase's Apple provider uses for web/Android sign-in.
// Apple caps the secret at six months; the scheduled workflow renews it monthly.
//   node scripts/apple-client-secret.mjs --print   prints a secret for first-time manual setup
//   node scripts/apple-client-secret.mjs           updates every Supabase project in SUPABASE_PROJECT_REFS (comma-separated) using SUPABASE_ACCESS_TOKEN
// Signing inputs: APPLE_TEAM_ID, APPLE_SIGN_IN_KEY_ID, APPLE_SIGN_IN_PRIVATE_KEY (.p8), APPLE_SERVICES_ID.
import { APPLE_CLIENT_SECRET_MAX_SECONDS, createAppleClientSecret } from '../lib/auth/appleClientSecret.ts';

const required = name => {
  const value = String(process.env[name] || '').trim();
  if (!value) throw new Error(`${name} is required.`);
  return value;
};

try {
  const key = { teamId: required('APPLE_TEAM_ID'), keyId: required('APPLE_SIGN_IN_KEY_ID'), privateKey: required('APPLE_SIGN_IN_PRIVATE_KEY') };
  const servicesId = process.env.APPLE_SERVICES_ID?.trim() || 'co.allmydays.app.auth';
  // A day short of Apple's maximum keeps clock skew from producing a rejected secret.
  const { secret, expiresAt } = await createAppleClientSecret(key, servicesId, { ttlSeconds: APPLE_CLIENT_SECRET_MAX_SECONDS - 86_400 });
  if (process.argv.includes('--print')) {
    console.log(secret);
    console.error(`[apple] Secret for ${servicesId} expires ${expiresAt.toISOString()}.`);
  } else {
    const token = required('SUPABASE_ACCESS_TOKEN');
    const refs = required('SUPABASE_PROJECT_REFS').split(',').map(ref => ref.trim()).filter(Boolean);
    // Preview and production are separate Supabase projects; one failure must not skip the others.
    for (const ref of refs) {
      const response = await fetch(`https://api.supabase.com/v1/projects/${encodeURIComponent(ref)}/config/auth`, {
        method: 'PATCH',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ external_apple_secret: secret }),
        signal: AbortSignal.timeout(30_000)
      }).catch(error => ({ ok: false, status: error.name }));
      if (response.ok) console.log(`[apple] ${ref}: Apple secret renewed for ${servicesId}; expires ${expiresAt.toISOString()}.`);
      else {
        console.error(`[apple] ${ref}: Supabase rejected the update (${response.status}).`);
        process.exitCode = 1;
      }
    }
  }
} catch (error) {
  console.error(`[apple] ${error.message}`);
  process.exitCode = 1;
}
