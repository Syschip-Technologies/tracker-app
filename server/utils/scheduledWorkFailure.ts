type ExportWorkStage = 'process' | 'release';

function failureReason(error: unknown): string {
  // Drizzle wraps provider failures in `cause`; never emit the SQL/parameters
  // from the wrapper or the underlying provider's message.
  let current = error;
  for (let depth = 0; depth < 4 && current instanceof Error; depth += 1) {
    const message = current.message;
    if (/archive_storage_timeout/i.test(message)) return 'storage_timeout';
    if (/too many subrequests/i.test(message)) return 'subrequest_limit';
    if (/no such (?:table|column)/i.test(message)) return 'database_schema';
    if (/SQLITE_BUSY|database is locked|D1.*overloaded/i.test(message)) return 'database_busy';
    if (/D1_ERROR|D1 HTTP error/i.test(message)) return 'database_failure';
    if (/timeout|timed out/i.test(message) || current.name === 'TimeoutError') return 'timeout';
    if (/fetch failed|network|connection reset/i.test(message)) return 'network_failure';
    if (/not configured|unconfigured|missing runtimeConfig|missing.*environment/i.test(message)) return 'configuration';
    current = current.cause;
  }
  return 'unexpected_failure';
}

export class ScheduledWorkFailure extends Error {
  readonly diagnostic: {
    stage: 'claim' | 'failure_checkpoint';
    reason: string;
    workStage?: ExportWorkStage;
    workReason?: string;
  };

  constructor(stage: 'claim' | 'failure_checkpoint', error: unknown, work?: { stage: ExportWorkStage; error: unknown }) {
    super(`Scheduled work failed during ${stage}`, { cause: error });
    this.diagnostic = {
      stage, reason: failureReason(error),
      ...(work ? { workStage: work.stage, workReason: failureReason(work.error) } : {})
    };
  }
}

export function scheduledWorkFailureDiagnostic(error: unknown) {
  return error instanceof ScheduledWorkFailure ? error.diagnostic : { reason: failureReason(error) };
}
