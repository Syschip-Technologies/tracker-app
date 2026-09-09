import { disableCache, requireUserId } from '~~/server/utils/auth';
import {
  getAvailableExportJob, getLatestExportJob, publicExportStatus
} from '~~/server/db/repositories/accountExports';

export default defineEventHandler(async (event) => {
  const userId = await requireUserId(event, { allowDemo: false });
  disableCache(event);
  const [job, available] = await Promise.all([
    getLatestExportJob(userId), getAvailableExportJob(userId)
  ]);
  return {
    export: job ? publicExportStatus(job) : null,
    availableExport: available && available.id !== job?.id ? publicExportStatus(available) : null
  };
});
