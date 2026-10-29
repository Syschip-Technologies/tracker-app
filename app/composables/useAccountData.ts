import type { AccountExportStatus } from '~~/lib/domain/accountExport';
import { currentAccountClientEpoch, purgeCurrentAccountClientData } from '~/utils/accountDeletionClient';

type ExportResponse = {
  export: AccountExportStatus | null;
  availableExport?: AccountExportStatus | null;
};

export type AccountDataOperation =
  | 'request-export'
  | 'retry-export'
  | 'request-deletion-code'
  | 'verify-deletion-code'
  | 'reauth-deletion'
  | 'delete-account';

export function useAccountData() {
  const api = useAppApi();
  const reauth = useOAuthReauth();
  const user = useSupabaseUser();
  const config = useRuntimeConfig();
  const exportsUiEnabled = computed(() => String(config.public.accountExportUiEnabled) === 'true');
  const supabase = useSupabaseClient();
  const { resetAnalyticsUser } = useAnalytics();
  const nuxtState = useNuxtApp().payload.state as Record<string, unknown>;
  const activeOperation = ref<AccountDataOperation | null>(null);
  const busy = computed(() => activeOperation.value !== null);
  const error = ref<string | null>(null);
  const challenge = ref<{ id: string; expiresAt: string } | null>(null);
  const deletionProof = ref<string | null>(null);
  const exportRequestKey = ref<string | null>(null);
  const deletionRequestKey = ref<string | null>(null);
  // null while unknown: the Delete view only blocks verification on a confirmed `false`.
  const deletionAvailable = ref<boolean | null>(null);
  const accountId = computed(() => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  });
  let accountEpoch = 0;
  const operationContext = () => ({
    epoch: accountEpoch,
    clientEpoch: currentAccountClientEpoch(),
    owner: accountId.value
  });
  const operationIsCurrent = (operation: ReturnType<typeof operationContext>) => (
    operation.epoch === accountEpoch
    && operation.clientEpoch === currentAccountClientEpoch()
    && operation.owner === accountId.value
  );

  const { data, pending, refresh, error: statusError } = useAsyncData<ExportResponse>(
    `account-data-export-status:${accountId.value || 'anonymous'}`,
    async () => {
      if (!exportsUiEnabled.value) return { export: null, availableExport: null };
      const owner = accountId.value;
      if (!owner) return { export: null, availableExport: null };
      const result = await api.fetchApi<ExportResponse>('/api/account/exports');
      return accountId.value === owner ? result : { export: null, availableExport: null };
    },
    { immediate: exportsUiEnabled.value, default: () => ({ export: null, availableExport: null }) }
  );
  const exportStatus = computed(() => data.value?.export ?? null);
  const availableExport = computed(() => data.value?.availableExport ?? null);
  const statusHasSettled = ref(!pending.value);
  watch(pending, (isPending) => {
    if (!isPending) statusHasSettled.value = true;
  }, { immediate: true });
  const initialStatusPending = computed(() => (
    pending.value
    && !statusHasSettled.value
    && !exportStatus.value
    && !availableExport.value
  ));

  watch(accountId, () => {
    accountEpoch += 1;
    activeOperation.value = null;
    error.value = null;
    challenge.value = null;
    deletionProof.value = null;
    exportRequestKey.value = null;
    deletionRequestKey.value = null;
    deletionAvailable.value = null;
    data.value = { export: null, availableExport: null };
    statusHasSettled.value = false;
    if (exportsUiEnabled.value && accountId.value) void refresh();
  });

  const requestExport = async () => {
    if (!exportsUiEnabled.value || busy.value) return;
    const operation = operationContext();
    if (!operation.owner) return;
    activeOperation.value = 'request-export'; error.value = null;
    try {
      exportRequestKey.value ||= crypto.randomUUID();
      const priorReady = exportStatus.value?.state === 'ready' ? exportStatus.value : availableExport.value;
      const result = await api.fetchApi<ExportResponse>('/api/account/exports', {
        method: 'POST', headers: { 'Idempotency-Key': exportRequestKey.value }
      });
      if (!operationIsCurrent(operation)) return;
      data.value = { ...result, availableExport: result.availableExport ?? priorReady };
      exportRequestKey.value = null;
    } catch (reason: any) {
      if (operationIsCurrent(operation)) {
        error.value = apiErrorMessage(reason, 'Your export could not be requested.');
      }
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  const retryExport = async () => {
    if (!exportsUiEnabled.value || !exportStatus.value || busy.value) return;
    const operation = operationContext();
    if (!operation.owner) return;
    const exportId = exportStatus.value.id;
    activeOperation.value = 'retry-export'; error.value = null;
    try {
      const priorReady = availableExport.value;
      const result = await api.fetchApi<ExportResponse>(`/api/account/exports/${encodeURIComponent(exportId)}/retry`, {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }
      });
      if (!operationIsCurrent(operation)) return;
      data.value = { ...result, availableExport: result.availableExport ?? priorReady };
    } catch (reason: any) {
      if (operationIsCurrent(operation)) error.value = apiErrorMessage(reason, 'Your export could not be retried.');
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  const openWebAccountData = async () => {
    const origin = String(config.public.mobileApiOrigin || '').replace(/\/+$/, '');
    if (!origin) {
      error.value = 'The web account address is not configured in this app build.';
      return;
    }
    try {
      const { Browser } = await import('@capacitor/browser');
      await Browser.open({ url: `${origin}/app/settings/data` });
    } catch {
      error.value = 'The secure browser could not be opened. Try again.';
    }
  };

  const downloadExport = async () => {
    const path = exportStatus.value?.downloadPath;
    if (!exportsUiEnabled.value || !path || !import.meta.client) return;
    if (isCapacitorNativeRuntime()) return await openWebAccountData();
    window.location.assign(path);
  };

  const downloadAvailableExport = async () => {
    if (!exportsUiEnabled.value || !availableExport.value?.downloadPath || !import.meta.client) return;
    if (isCapacitorNativeRuntime()) return await openWebAccountData();
    window.location.assign(availableExport.value.downloadPath);
  };

  const loadDeletionAvailability = async () => {
    const operation = operationContext();
    if (!operation.owner) return;
    try {
      const result = await api.fetchApi<{ available: boolean }>('/api/account/deletion');
      if (operationIsCurrent(operation)) deletionAvailable.value = result.available;
    } catch {
      // Unknown stays unknown; the deletion request itself reports a disabled gate.
    }
  };

  const startDeletionVerification = async () => {
    if (busy.value) return;
    const operation = operationContext();
    if (!operation.owner) return;
    activeOperation.value = 'request-deletion-code'; error.value = null; deletionProof.value = null;
    try {
      const result = await api.fetchApi<{ challengeId: string; expiresAt: string }>('/api/account/deletion/challenge', { method: 'POST' });
      if (operationIsCurrent(operation)) {
        challenge.value = { id: result.challengeId, expiresAt: result.expiresAt };
      }
    } catch (reason: any) {
      if (operationIsCurrent(operation)) error.value = apiErrorMessage(reason, 'A verification email could not be sent.');
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  const verifyDeletionCode = async (token: string) => {
    if (!challenge.value || busy.value) return false;
    const operation = operationContext();
    if (!operation.owner) return false;
    const challengeId = challenge.value.id;
    activeOperation.value = 'verify-deletion-code'; error.value = null;
    try {
      const result = await api.fetchApi<{ proof: string }>('/api/account/deletion/verify', {
        method: 'POST', body: { challengeId, token }
      });
      if (!operationIsCurrent(operation)) return false;
      deletionProof.value = result.proof;
      return true;
    } catch (reason: any) {
      if (operationIsCurrent(operation)) error.value = apiErrorMessage(reason, 'That verification code is invalid or expired.');
      return false;
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  /** Confirms deletion by signing in again with the account's Apple/Google login instead of an email code. */
  const confirmDeletionBySignIn = async () => {
    if (busy.value || !reauth.provider.value) return false;
    const operation = operationContext();
    if (!operation.owner) return false;
    activeOperation.value = 'reauth-deletion'; error.value = null; deletionProof.value = null;
    try {
      if (!await reauth.reauthenticate()) return false;
      // Signing in as a different account resets this flow through the account watcher.
      if (!operationIsCurrent(operation)) return false;
      const result = await api.fetchApi<{ challengeId: string; proof: string; expiresInSeconds: number }>(
        '/api/account/deletion/reauth', { method: 'POST' }
      );
      if (!operationIsCurrent(operation)) return false;
      challenge.value = { id: result.challengeId, expiresAt: new Date(Date.now() + result.expiresInSeconds * 1000).toISOString() };
      deletionProof.value = result.proof;
      return true;
    } catch (reason: any) {
      if (operationIsCurrent(operation)) error.value = apiErrorMessage(reason, 'Sign-in could not be confirmed. Try again.');
      return false;
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  const cancelDeletionVerification = () => {
    challenge.value = null;
    deletionProof.value = null;
    deletionRequestKey.value = null;
    error.value = null;
  };

  const clearError = () => { error.value = null; };

  const permanentlyDelete = async (confirmation: string) => {
    if (!challenge.value || !deletionProof.value || busy.value || confirmation !== 'DELETE') return false;
    const operation = operationContext();
    const owner = operation.owner;
    if (!owner) return false;
    const challengeId = challenge.value.id;
    const proof = deletionProof.value;
    activeOperation.value = 'delete-account'; error.value = null;
    try {
      deletionRequestKey.value ||= crypto.randomUUID();
      const accepted = await api.fetchApi<{ operationId: string }>('/api/account/deletion', {
        method: 'POST', headers: { 'Idempotency-Key': deletionRequestKey.value },
        body: { challengeId, proof, confirmation: 'DELETE' }
      });
      // The accepted deletion belongs to the captured account. If another user
      // became current while the request was in flight, never touch their state.
      if (!operationIsCurrent(operation)) return true;
      const isNotAnotherAccount = () => !accountId.value || accountId.value === owner;
      const cleaned = await purgeCurrentAccountClientData(owner, {
        nuxtState,
        isAccountCurrent: isNotAnotherAccount
      });
      if (cleaned && isNotAnotherAccount()) {
        resetAnalyticsUser();
        if (accountId.value === owner) await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        if (accountId.value && accountId.value !== owner) return true;
        // The operation ID lets support look up completion after the session is gone.
        if (import.meta.client) window.location.replace(`/login?accountDeleted=1&ref=${encodeURIComponent(accepted.operationId)}`);
      }
      return true;
    } catch (reason: any) {
      // A lost acceptance response is reconciled by the lifecycle gate: refresh
      // or sign-out will receive 410, while reusing the same proof is harmless.
      if (operationIsCurrent(operation)) {
        error.value = apiErrorMessage(reason, 'Deletion could not be confirmed. Check your connection and try again.');
      }
      return false;
    } finally { if (operationIsCurrent(operation)) activeOperation.value = null; }
  };

  return {
    exportsUiEnabled, exportStatus, availableExport, pending, initialStatusPending, statusError,
    busy, operation: activeOperation, error, challenge, deletionProof, refresh, deletionAvailable, loadDeletionAvailability,
    requestExport, retryExport, downloadExport, downloadAvailableExport, startDeletionVerification,
    reauthProvider: reauth.provider, confirmDeletionBySignIn, verifyDeletionCode, cancelDeletionVerification, clearError, permanentlyDelete
  };
}
