import { claimDueEmails, finishEmail } from '~~/server/db/repositories/emailOutbox';
import { getEmailConfig } from './config';
import { queuedTemplates } from './templates';
import { deliverEmail, EmailDeliveryError } from './transport';
import { trialReminderStillDue } from '../trialNotices';

/** Drains the email outbox from scheduled work. Bounded per tick; leases make overlap safe. */
export async function processEmailOutbox(limit = 20) {
  const config = getEmailConfig();
  if (!config.enabled) return;
  for (const row of await claimDueEmails(limit)) {
    const render = queuedTemplates[row.template];
    if (!render) {
      await finishEmail(row.id, row.leaseToken!, { kind: 'discard', code: 'unknown_template' });
      continue;
    }
    if (row.template === 'billing.trial_ending') {
      const due = await trialReminderStillDue(row.userId, JSON.parse(row.dataJson)).catch(() => null);
      if (due === null) {
        await finishEmail(row.id, row.leaseToken!, { kind: 'retry', code: 'eligibility_unavailable' });
        continue;
      }
      if (!due) {
        await finishEmail(row.id, row.leaseToken!, { kind: 'discard', code: 'no_longer_due' });
        continue;
      }
    }
    const from = row.category === 'billing' ? config.fromBilling : config.fromAuth;
    if (!from) {
      await finishEmail(row.id, row.leaseToken!, { kind: 'retry', code: 'sender_unconfigured' });
      continue;
    }
    try {
      const rendered = render(JSON.parse(row.dataJson));
      const result = await deliverEmail({ to: row.toEmail, from, ...(config.replyTo ? { replyTo: config.replyTo } : {}), ...rendered });
      await finishEmail(row.id, row.leaseToken!, { kind: 'sent', messageId: result.messageId });
    } catch (error) {
      if (error instanceof EmailDeliveryError && !error.retryable) {
        await finishEmail(row.id, row.leaseToken!, { kind: 'discard', code: error.code });
      } else {
        await finishEmail(row.id, row.leaseToken!, { kind: 'retry', code: error instanceof EmailDeliveryError ? error.code : 'render_or_send_failed' });
      }
    }
  }
}
