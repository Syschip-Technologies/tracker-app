export const ACCOUNT_DATA_EXPORTS_ENV = 'NUXT_ACCOUNT_DATA_EXPORT_REQUESTS_ENABLED';
export const ACCOUNT_DATA_DELETION_ENV = 'NUXT_ACCOUNT_DATA_DELETION_ACCEPTANCE_ENABLED';

export const ACCOUNT_DATA_RUNTIME_DEFAULTS = {
  exportRequestsEnabled: false,
  deletionAcceptanceEnabled: false
} as const;

export function resolveAccountDataCodeGates(configured: {
  exportRequestsEnabled?: unknown;
  deletionAcceptanceEnabled?: unknown;
} | undefined, runtimeEnv: Record<string, unknown> = {}) {
  const exportOverride = runtimeEnv[ACCOUNT_DATA_EXPORTS_ENV];
  const deletionOverride = runtimeEnv[ACCOUNT_DATA_DELETION_ENV];
  return {
    exportRequestsEnabled: exportOverride === undefined
      ? configured?.exportRequestsEnabled === true
      : exportOverride === true || exportOverride === 'true',
    deletionAcceptanceEnabled: deletionOverride === undefined
      ? configured?.deletionAcceptanceEnabled === true
      : deletionOverride === true || deletionOverride === 'true'
  };
}
