import { expireStoryIngestionDrafts } from '~~/server/db/repositories/storyIngestion';

export default defineNitroPlugin((nitroApp) => {
  nitroApp.hooks.hook('cloudflare:scheduled', ({ context }) => {
    context.waitUntil(expireStoryIngestionDrafts()
      .then((count) => {
        if (count > 0) console.info('[story-ingestion] cleanup_completed', { operation: 'cleanup', count });
      })
      .catch((error) => {
        console.error('[story-ingestion] cleanup_failed', {
          operation: 'cleanup',
          code: String((error as Error)?.name ?? 'unknown')
        });
      }));
  });
});
