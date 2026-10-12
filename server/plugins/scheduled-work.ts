import { runScheduledMinute, runScheduledHour } from '~~/server/utils/scheduledWork';

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('cloudflare:scheduled', ({ controller, context }) => {
    if (controller.cron === '* * * * *') {
      context.waitUntil(runScheduledMinute(new Date(controller.scheduledTime)));
    } else if (controller.cron === '0 * * * *') {
      context.waitUntil(runScheduledHour(new Date(controller.scheduledTime)));
    }
  });
});
