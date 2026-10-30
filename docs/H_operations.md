# H: Operations

Purpose: recurring human duties once the app is live. Owners: `server/utils/email/`, `server/utils/storageWatch.ts`, `scripts/d1-backup.mjs`. Detail: [production-security-operations.md](production-security-operations.md), [backup-recovery.md](backup-recovery.md).

- Check the support mailbox daily: refunds, deletion, rights requests, complaints.
- A "Storage watch" email means an account hit 80% of 20 GB: follow KIM K32.
- Keep Worker secrets and the backup decryption key in the password manager, never in chat or code.
- Monthly: confirm backups and their heartbeat ran, and the Apple sign-in secret renewal workflow passed.
- Before launch: check the email sending quota and set Sentry alerts.
- Provider dashboards (Cloudflare, Supabase, PostHog): review settings before enabling features.
