import type { AccountExportStatus } from '~~/lib/domain/accountExport';
import { purgeCurrentAccountClientData } from '~/utils/accountDeletionClient';

type ExportResponse = {
  export: AccountExportStatus | null;
  availableExport?: AccountExportStatus | null;
};

export function useAccountData() {
  const api = useAppApi();
  const user = useSupabaseUser();
  const config = useRuntimeConfig();
  const { isDemoMode } = useDemoMode();
  const supabase = useSupabaseClient();
  const { resetAnalyticsUser } = useAnalytics();
  const busy = ref(false);
  const error = ref<string | null>(null);
  const challenge = ref<{ id: string; expiresAt: string } | null>(null);
  const deletionProof = ref<string | null>(null);
  const exportRequestKey = ref<string | null>(null);
  const deletionRequestKey = ref<string | null>(null);
  const accountId = computed(() => {
    const current = user.value as { id?: string; sub?: string } | null;
    return current?.id || current?.sub || null;
  });
  let accountEpoch = 0;

  const { data, pending, refresh } = useAsyncData<ExportResponse>(
    `account-data-export-status:${accountId.value || 'anonymous'}`,
    async () => {
      if (isDemoMode.value) return { export: null };
      const owner = accountId.value;
      if (!owner) return { export: null, availableExport: null };
      const result = await api.fetchApi<ExportResponse>('/api/account/exports');
      return accountId.value === owner ? result : { export: null, availableExport: null };
    },
    { default: () => ({ export: null, availableExport: null }) }
  );
  const exportStatus = computed(() => data.value?.export ?? null);
  const availableExport = computed(() => data.value?.availableExport ?? null);

  watch(accountId, () => {
    accountEpoch += 1;
    busy.value = false;
    error.value = null;
    challenge.value = null;
    deletionProof.value = null;
    exportRequestKey.value = null;
    deletionRequestKey.value = null;
    data.value = { export: null, availableExport: null };
    if (accountId.value && !isDemoMode.value) void refresh();
  });

  const requestExport = async () => {
    if (busy.value || isDemoMode.value) return;
    const epoch = accountEpoch;
    const owner = accountId.value;
    busy.value = true; error.value = null;
    try {
      exportRequestKey.value ||= crypto.randomUUID();
      const priorReady = exportStatus.value?.state === 'ready' ? exportStatus.value : availableExport.value;
      const result = await api.fetchApi<ExportResponse>('/api/account/exports', {
        method: 'POST', headers: { 'Idempotency-Key': exportRequestKey.value }
      });
      if (epoch !== accountEpoch || accountId.value !== owner) return;
      data.value = { ...result, availableExport: result.availableExport ?? priorReady };
      exportRequestKey.value = null;
    } catch (reason: any) {
      if (epoch === accountEpoch) {
        error.value = reason?.data?.message || reason?.statusMessage || 'Your export could not be requested.';
      }
    } finally { if (epoch === accountEpoch) busy.value = false; }
  };

  const retryExport = async () => {
    if (!exportStatus.value || busy.value) return;
    const epoch = accountEpoch;
    const owner = accountId.value;
    const exportId = exportStatus.value.id;
    busy.value = true; error.value = null;
    try {
      const priorReady = availableExport.value;
      const result = await api.fetchApi<ExportResponse>(`/api/account/exports/${encodeURIComponent(exportId)}/retry`, {
        method: 'POST', headers: { 'Idempotency-Key': crypto.randomUUID() }
      });
      if (epoch !== accountEpoch || accountId.value !== owner) return;
      data.value = { ...result, availableExport: result.availableExport ?? priorReady };
    } catch (reason: any) {
      if (epoch === accountEpoch) error.value = reason?.statusMessage || 'Your export could not be retried.';
    } finally { if (epoch === accountEpoch) busy.value = false; }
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
    if (!path || !import.meta.client) return;
    if (isCapacitorNativeRuntime()) return await openWebAccountData();
    window.location.assign(path);
  };

  const downloadAvailableExport = async () => {
    if (!availableExport.value?.downloadPath || !import.meta.client) return;
    if (isCapacitorNativeRuntime()) return await openWebAccountData();
    window.location.assign(availableExport.value.downloadPath);
  };

  const startDeletionVerification = async () => {
    if (busy.value || isDemoMode.value) return;
    const epoch = accountEpoch;
    const owner = accountId.value;
    busy.value = true; error.value = null; deletionProof.value = null;
    try {
      const result = await api.fetchApi<{ challengeId: string; expiresAt: string }>('/api/account/deletion/challenge', { method: 'POST' });
      if (epoch === accountEpoch && accountId.value === owner) {
        challenge.value = { id: result.challengeId, expiresAt: result.expiresAt };
      }
    } catch (reason: any) {
      if (epoch === accountEpoch) error.value = reason?.statusMessage || 'A verification email could not be sent.';
    } finally { if (epoch === accountEpoch) busy.value = false; }
  };

  const verifyDeletionCode = async (token: string) => {
    if (!challenge.value || busy.value) return false;
    const epoch = accountEpoch;
    const owner = accountId.value;
    const challengeId = challenge.value.id;
    busy.value = true; error.value = null;
    try {
      const result = await api.fetchApi<{ proof: string }>('/api/account/deletion/verify', {
        method: 'POST', body: { challengeId, token }
      });
      if (epoch !== accountEpoch || accountId.value !== owner) return false;
      deletionProof.value = result.proof;
      return true;
    } catch (reason: any) {
      if (epoch === accountEpoch) error.value = reason?.statusMessage || 'That verification code is invalid or expired.';
      return false;
    } finally { if (epoch === accountEpoch) busy.value = false; }
  };

  const cancelDeletionVerification = () => {
    challenge.value = null;
    deletionProof.value = null;
    deletionRequestKey.value = null;
    error.value = null;
  };

  const permanentlyDelete = async (confirmation: string) => {
    if (!challenge.value || !deletionProof.value || busy.value || confirmation !== 'DELETE') return false;
    const epoch = accountEpoch;
    const owner = accountId.value;
    if (!owner) return false;
    const challengeId = challenge.value.id;
    const proof = deletionProof.value;
    busy.value = true; error.value = null;
    try {
      deletionRequestKey.value ||= crypto.randomUUID();
      await api.fetchApi('/api/account/deletion', {
        method: 'POST', headers: { 'Idempotency-Key': deletionRequestKey.value },
        body: { challengeId, proof, confirmation: 'DELETE' }
      });
      await purgeCurrentAccountClientData(owner);
      if (epoch === accountEpoch && accountId.value === owner) {
        resetAnalyticsUser();
        await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined);
        if (import.meta.client) window.location.replace('/login?accountDeleted=1');
      }
      return true;
    } catch (reason: any) {
      // A lost acceptance response is reconciled by the lifecycle gate: refresh
      // or sign-out will receive 410, while reusing the same proof is harmless.
      if (epoch === accountEpoch) {
        error.value = reason?.statusMessage || 'Deletion could not be confirmed. Check your connection and try again.';
      }
      return false;
    } finally { if (epoch === accountEpoch) busy.value = false; }
  };

  return {
    exportStatus, availableExport, pending, busy, error, challenge, deletionProof, refresh,
    requestExport, retryExport, downloadExport, downloadAvailableExport, startDeletionVerification,
    verifyDeletionCode, cancelDeletionVerification, permanentlyDelete
  };
}
