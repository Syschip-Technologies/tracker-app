/** Email configuration. Sender addresses are plain vars; the hook secret is a Worker secret. */
export interface EmailConfig {
  enabled: boolean;
  fromAuth: string;
  fromBilling: string;
  replyTo: string;
  hookSecret: string;
  supabaseUrl: string;
}

const value = (name: string) => String(process.env[name] || '').trim();

export function getEmailConfig(): EmailConfig {
  return {
    enabled: value('NUXT_EMAIL_ENABLED') === 'true',
    fromAuth: value('EMAIL_FROM_AUTH'),
    fromBilling: value('EMAIL_FROM_BILLING'),
    replyTo: value('EMAIL_REPLY_TO'),
    hookSecret: value('SEND_EMAIL_HOOK_SECRET'),
    supabaseUrl: value('SUPABASE_URL').replace(/\/+$/, '')
  };
}
