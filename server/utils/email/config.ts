import { runtimeEnv } from '../runtimeEnv';

/** Email configuration. Sender addresses are plain vars; the hook secret
 * (`SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET`) is a Worker secret. */
export interface EmailConfig {
  enabled: boolean;
  fromAuth: string;
  fromBilling: string;
  replyTo: string;
  hookSecret: string;
  supabaseUrl: string;
}

const value = runtimeEnv;

/** The Supabase URL is a build input (the Supabase module's public runtime config); a runtime
 * SUPABASE_URL var wins when present. */
function supabaseUrl() {
  let configured = '';
  try { configured = String((useRuntimeConfig() as any)?.public?.supabase?.url || ''); } catch { /* tests */ }
  return (value('SUPABASE_URL') || configured).replace(/\/+$/, '');
}

export function getEmailConfig(): EmailConfig {
  return {
    enabled: value('NUXT_EMAIL_ENABLED') === 'true',
    fromAuth: value('EMAIL_FROM_AUTH'),
    fromBilling: value('EMAIL_FROM_BILLING'),
    replyTo: value('EMAIL_REPLY_TO'),
    hookSecret: value('SUPABASE_SEND_EMAIL_AUTH_HOOK_SECRET'),
    supabaseUrl: supabaseUrl()
  };
}
