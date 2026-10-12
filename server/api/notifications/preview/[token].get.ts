import { createError, defineEventHandler, getRouterParam, setResponseHeader } from 'h3';
import { authorizedReminderPreview, resolveReminderPreview } from '~~/server/utils/reminderMediaPreview';
import { privateMediaResponse } from '~~/server/utils/privateMediaResponse';

export default defineEventHandler(async (event) => {
  setResponseHeader(event, 'Cache-Control', 'private, no-store');
  try {
    const preview = await resolveReminderPreview(getRouterParam(event, 'token') ?? '');
    if (preview) {
      return await privateMediaResponse(event, {
        pathname: preview.row.thumbPathname, contentType: preview.row.thumbContentType,
        knownBytes: preview.row.thumbBytes, mediaId: preview.row.id, userId: preview.row.userId, attachment: false,
        authorize: async () => {
          const current = await authorizedReminderPreview(preview.claims);
          return Boolean(current && current.thumbPathname === preview.row.thumbPathname
            && current.thumbBytes === preview.row.thumbBytes && current.thumbContentType === preview.row.thumbContentType);
        }
      });
    }
  } catch {
    // Capabilities and storage paths must not enter provider/app exception logs.
  }
  throw createError({ statusCode: 404, statusMessage: 'Not found' });
});
