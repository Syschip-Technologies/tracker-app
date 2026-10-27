import {
  STORY_INGESTION_TEXT_MAX_LENGTH,
  clonePlainData,
  storyIngestionCapabilitiesSchema,
  storyIngestionDraftV1Schema,
  type StoryIngestionDraftV1,
  type StoryIngestionItem,
  type StoryIngestionSourceKind
} from '~~/lib/domain/storyIngestion';
import type { LifeSetupRecordingTake } from './useLifeSetupRecorder';
import { sameLifeSetupReviewInputs } from '~/utils/lifeSetupReview';
import { apiErrorMessage } from '~/utils/apiError';
import { onBeforeUnmount, onMounted, ref, shallowRef, watch, type Ref } from 'vue';

type StoryLifeSetupApi = {
  fetchApi<T = unknown>(url: string, options?: Record<string, unknown>): Promise<T>;
};

type StoryLifeSetupOptions = {
  onCommitted?: (canonicalIds: string[]) => Promise<void> | void;
  api?: StoryLifeSetupApi;
  user?: Ref<{ id?: string } | null>;
  randomUUID?: () => string;
  now?: () => number;
  sleep?: (milliseconds: number) => Promise<void>;
  recoveryStore?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
  registerLifecycle?: boolean;
};

const RECOVERY_STORAGE_PREFIX = 'all-my-days:life-setup-commit:v1';

function apiErrorBody(reason: any): Record<string, any> {
  const body = reason?.data ?? reason?.response?._data;
  return body && typeof body === 'object' ? body : {};
}

function apiErrorDetails(reason: any): Record<string, any> {
  const body = apiErrorBody(reason);
  return body.data && typeof body.data === 'object' ? body.data : body;
}

function apiErrorStatus(reason: any): number | undefined {
  const body = apiErrorBody(reason);
  return reason?.statusCode ?? reason?.status ?? reason?.response?.status ?? body.statusCode;
}


function isNetworkApiError(reason: any): boolean {
  if (apiErrorStatus(reason)) return false;
  const message = String(reason?.message ?? reason ?? '');
  return reason instanceof TypeError || /failed to fetch|networkerror|load failed|no response/i.test(message);
}

function browserRecoveryStore(): Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> {
  return {
    getItem: (key) => typeof localStorage === 'undefined' ? null : localStorage.getItem(key),
    setItem: (key, value) => { if (typeof localStorage !== 'undefined') localStorage.setItem(key, value); },
    removeItem: (key) => { if (typeof localStorage !== 'undefined') localStorage.removeItem(key); }
  };
}

function recordingFilename(mimeType: string) {
  const mime = mimeType.toLowerCase().split(';', 1)[0];
  if (mime === 'audio/aac') return 'life-setup.aac';
  if (mime === 'audio/ogg') return 'life-setup.ogg';
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'life-setup.m4a';
  return 'life-setup.webm';
}

export function useStoryLifeSetup(options: StoryLifeSetupOptions = {}) {
  const api = options.api ?? useAppApi();
  const randomUUID = options.randomUUID ?? (() => crypto.randomUUID());
  const now = options.now ?? Date.now;
  const sleep = options.sleep ?? ((milliseconds: number) => new Promise<void>((resolve) => setTimeout(resolve, milliseconds)));
  const user: Ref<unknown> = options.user ?? useSupabaseUser();
  const recoveryStore = options.recoveryStore ?? browserRecoveryStore();
  const capabilities = shallowRef<ReturnType<typeof storyIngestionCapabilitiesSchema.parse> | null>(null);
  const draft = shallowRef<StoryIngestionDraftV1 | null>(null);
  const open = ref(false);
  const sourceKind = ref<StoryIngestionSourceKind>('life_setup_audio');
  const typedText = ref('');
  const processing = ref(false);
  const committing = ref(false);
  const saving = ref(false);
  const addingKind = ref<'memory' | 'phase' | null>(null);
  const error = ref<string | null>(null);
  const lastCommitError = shallowRef<unknown>(null);
  const conflict = ref(false);
  const reviewSaveFailed = ref(false);
  const problemItemIds = ref<string[]>([]);
  const statusCheckAvailable = ref(false);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let pendingReviewSnapshot: StoryIngestionItem[] | null = null;
  let saveChain: Promise<void> = Promise.resolve();
  let generation = 0;
  let reloadRequest = 0;
  let pendingConfirmation: { draftId: string; id: string } | null = null;
  let pendingAttempt: {
    draftId: string;
    sourceKind: StoryIngestionSourceKind;
    sourceText: string | null;
    sourceTake: LifeSetupRecordingTake | null;
    expectedRevision: number;
    id: string;
  } | null = null;
  let pendingAdd: { draftId: string; kind: 'memory' | 'phase'; id: string } | null = null;
  let pollCancel: (() => void) | null = null;
  let processAbort: AbortController | null = null;
  const reconciledReceipts = new Set<string>();

  const accountId = (value: unknown) => {
    if (!value || typeof value !== 'object') return null;
    const candidate = value as { id?: unknown; sub?: unknown };
    const id = typeof candidate.sub === 'string' ? candidate.sub : typeof candidate.id === 'string' ? candidate.id : null;
    return id?.trim() || null;
  };
  const recoveryKey = () => {
    const id = accountId(user.value);
    return id ? `${RECOVERY_STORAGE_PREFIX}:${id}` : null;
  };
  const readRecovery = () => {
    try {
      const key = recoveryKey();
      if (!key) return null;
      const value = JSON.parse(recoveryStore.getItem(key) ?? 'null');
      return value && typeof value.draftId === 'string' && typeof value.id === 'string'
        ? value as { draftId: string; id: string }
        : null;
    } catch {
      return null;
    }
  };
  const persistRecovery = (value: { draftId: string; id: string }) => {
    const key = recoveryKey();
    if (!key) return;
    try { recoveryStore.setItem(key, JSON.stringify(value)); } catch { /* storage may be unavailable */ }
  };
  const clearRecovery = (draftId: string, confirmationId: string) => {
    const stored = readRecovery();
    if (stored?.draftId === draftId && stored.id === confirmationId) {
      const key = recoveryKey();
      if (!key) return;
      try { recoveryStore.removeItem(key); } catch { /* storage may be unavailable */ }
    }
  };

  const cancelPolling = () => {
    if (pollCancel) pollCancel();
    pollCancel = null;
  };
  const ownsOpenDraft = (requestGeneration: number, draftId: string) => generation === requestGeneration
    && open.value
    && draft.value?.id === draftId;
  const processingExpiredMessage = () => sourceKind.value === 'life_setup_audio'
    ? 'Processing expired before it completed. Retry on the device with the recording, or record again.'
    : 'Processing expired before it completed. You can try what you wrote again.';

  const loadCapabilities = async (loadOptions: { reportError?: boolean } = {}) => {
    const requestGeneration = generation;
    try {
      if (await recoverPendingCommit(requestGeneration)) return capabilities.value;
      const next = storyIngestionCapabilitiesSchema.parse(await api.fetchApi('/api/story/ingestions/capabilities'));
      if (generation !== requestGeneration) return null;
      capabilities.value = next;
      return capabilities.value;
    } catch (reason: any) {
      if (generation !== requestGeneration) return null;
      capabilities.value = null;
      if (loadOptions.reportError) error.value = apiErrorMessage(reason, 'Could not load Life Setup.');
      return null;
    }
  };

  const applyCapabilities = (value: unknown) => {
    capabilities.value = storyIngestionCapabilitiesSchema.parse(value);
    return capabilities.value;
  };

  const reconcileReceipt = async (draftId: string, receipt: NonNullable<StoryIngestionDraftV1['receipt']>) => {
    const key = `${draftId}:${receipt.confirmationId}`;
    open.value = false;
    processing.value = false;
    committing.value = false;
    pendingConfirmation = null;
    pendingAttempt = null;
    clearRecovery(draftId, receipt.confirmationId);
    cancelPolling();
    if (reconciledReceipts.has(key)) return;
    reconciledReceipts.add(key);
    const ids = receipt.items.map((item) => item.canonicalId);
    const callback = await Promise.allSettled([
      Promise.resolve(options.onCommitted?.(ids)),
      loadCapabilities()
    ]);
    if (capabilities.value?.activeDraft?.id === draftId) {
      capabilities.value = { ...capabilities.value, activeDraft: null };
    }
    if (callback[0]?.status === 'rejected') {
      error.value = 'Your items were saved. Refresh My Story if they are not visible yet.';
    }
  };

  const setDraft = (value: unknown, reconcile = true) => {
    const next = storyIngestionDraftV1Schema.parse(value);
    draft.value = next;
    sourceKind.value = next.sourceKind;
    if (next.typedText != null) typedText.value = next.typedText;
    if (reconcile && next.state === 'committed' && next.receipt) void reconcileReceipt(next.id, next.receipt);
    return next;
  };

  async function recoverPendingCommit(requestGeneration = generation) {
    const recovery = readRecovery();
    if (!recovery) return false;
    pendingConfirmation = recovery;
    try {
      const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${recovery.draftId}`));
      if (generation !== requestGeneration) return false;
      if (latest.state === 'committed' && latest.receipt?.confirmationId === recovery.id) {
        setDraft(latest, false);
        await reconcileReceipt(latest.id, latest.receipt);
        return true;
      }
      return false;
    } catch (reason: any) {
      if (apiErrorStatus(reason) === 404 || apiErrorStatus(reason) === 410) {
        const key = recoveryKey();
        if (key) {
          try { recoveryStore.removeItem(key); } catch { /* storage may be unavailable */ }
        }
        pendingConfirmation = null;
      }
      return false;
    }
  }

  // knownError: the server's own answer to this device's request; it outranks the message inferred from the settled state.
  const pollProcessingDraft = async (draftId: string, requestGeneration: number, knownError: string | null = null) => {
    cancelPolling();
    let cancelled = false;
    const cancel = () => { cancelled = true; };
    pollCancel = cancel;
    const maxPollMs = 130_000;
    const startTime = now();
    let delay = 2_000;
    while (!cancelled && open.value && generation === requestGeneration && now() - startTime < maxPollMs) {
      await sleep(delay);
      if (cancelled || !open.value || generation !== requestGeneration) return;
      try {
        const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${draftId}`));
        if (cancelled || !open.value || generation !== requestGeneration) return;
        setDraft(latest);
        if (latest.state !== 'processing') {
          processing.value = false;
          statusCheckAvailable.value = false;
          error.value = latest.state === 'failed'
            ? (latest.errorCode === 'processing_expired'
                ? processingExpiredMessage()
                : knownError ?? 'The draft could not be prepared. You can try this source again.')
            : latest.state === 'capturing'
              ? knownError ?? 'The processing request was not confirmed. Try again to safely resend the same request.'
              : null;
          if (latest.state === 'review' || latest.state === 'failed') pendingAttempt = null;
          if (pollCancel === cancel) pollCancel = null;
          return;
        }
      } catch { /* continue polling until terminal or timeout */ }
      delay = 5_000;
    }
    if (!cancelled && open.value && generation === requestGeneration) {
      processing.value = false;
      statusCheckAvailable.value = true;
      error.value = 'Processing is taking longer than expected. Cancel and try again.';
    }
    if (pollCancel === cancel) pollCancel = null;
  };

  const openFlow = async () => {
    error.value = null; conflict.value = false; reviewSaveFailed.value = false; problemItemIds.value = [];
    statusCheckAvailable.value = false;
    const openGeneration = ++generation;
    try {
      if (await recoverPendingCommit(openGeneration)) return false;
      const caps = capabilities.value ?? await loadCapabilities({ reportError: true });
      if (!caps || generation !== openGeneration) return false;
      if (caps.activeDraft) {
        const active = await api.fetchApi(`/api/story/ingestions/${caps.activeDraft.id}`);
        if (generation !== openGeneration) return false;
        open.value = true;
        const activeDraft = setDraft(active);
        if (activeDraft.state === 'processing') {
          processing.value = true;
          void pollProcessingDraft(activeDraft.id, openGeneration);
        }
      } else {
        if (!caps.available) return false;
        const created = await api.fetchApi('/api/story/ingestions', {
          method: 'POST', body: { requestId: randomUUID(), sourceKind: sourceKind.value }
        });
        if (generation !== openGeneration) return false;
        typedText.value = '';
        pendingAttempt = null;
        pendingConfirmation = null;
        open.value = true;
        setDraft(created);
      }
      return open.value;
    } catch (reason: any) {
      if (generation === openGeneration) {
        open.value = false;
        error.value = apiErrorMessage(reason, 'Could not open Life Setup.');
      }
      return false;
    }
  };

  const reloadLatest = async () => {
    if (!draft.value) return;
    cancelPolling();
    const reloadGeneration = generation;
    const draftId = draft.value.id;
    const request = ++reloadRequest;
    // Reload replaces local edits, so no queued pre-reload snapshot may be saved afterward.
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    pendingReviewSnapshot = null;
    await saveChain;
    if (request !== reloadRequest || !ownsOpenDraft(reloadGeneration, draftId)) return;
    try {
      const latest = await api.fetchApi(`/api/story/ingestions/${draftId}`);
      if (request !== reloadRequest || !ownsOpenDraft(reloadGeneration, draftId)) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      pendingReviewSnapshot = null;
      setDraft(latest);
      typedText.value = draft.value?.typedText ?? '';
      pendingAttempt = null;
      processing.value = draft.value?.state === 'processing';
      statusCheckAvailable.value = false;
      conflict.value = false; reviewSaveFailed.value = false; error.value = null;
      problemItemIds.value = [];
      if (processing.value) void pollProcessingDraft(draftId, reloadGeneration);
    } catch (reason: any) {
      if (request === reloadRequest && ownsOpenDraft(reloadGeneration, draftId)) {
        error.value = apiErrorMessage(reason, 'Could not reload the latest draft.');
        processing.value = false;
        statusCheckAvailable.value = draft.value?.state === 'processing';
      }
    }
  };

  let checkingStatus = false;
  const checkStatus = async () => {
    const current = draft.value;
    if (!current || !open.value || checkingStatus || conflict.value) return false;
    checkingStatus = true;
    const requestGeneration = generation;
    statusCheckAvailable.value = false;
    processing.value = true;
    error.value = null;
    try {
      const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${current.id}`));
      if (generation !== requestGeneration || !open.value) return false;
      setDraft(latest);
      conflict.value = false;
      if (latest.state === 'processing') {
        processing.value = true;
        await pollProcessingDraft(latest.id, requestGeneration);
      } else {
        processing.value = false;
        if (latest.state === 'review' || latest.state === 'failed') pendingAttempt = null;
        if (latest.state === 'failed' && latest.errorCode === 'processing_expired') {
          error.value = processingExpiredMessage();
        }
      }
      return draft.value?.state === 'review';
    } catch (reason: any) {
      if (generation === requestGeneration && open.value) {
        processing.value = false;
        statusCheckAvailable.value = true;
        error.value = apiErrorMessage(reason, 'Could not check processing status.');
      }
      return false;
    } finally {
      checkingStatus = false;
    }
  };

  // Detect remote edits without replacing this device's unsaved form or review.
  let checkingRemote = false;
  const checkForRemoteChanges = async () => {
    const current = draft.value;
    if (!current || !open.value || checkingRemote || processing.value || committing.value
      || saving.value || addingKind.value || conflict.value || pendingReviewSnapshot) return;
    const requestGeneration = generation;
    checkingRemote = true;
    try {
      const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${current.id}`));
      if (!ownsOpenDraft(requestGeneration, current.id) || draft.value?.revision !== current.revision
        || processing.value || saving.value || committing.value || addingKind.value || pendingReviewSnapshot) return;
      if (latest.revision > current.revision) {
        conflict.value = true;
        statusCheckAvailable.value = false;
        error.value = 'This draft changed on another device. Reload the latest draft to continue.';
      }
    } catch { /* Keep local work intact while offline; mutations still enforce revisions. */ }
    finally { checkingRemote = false; }
  };

  const saveCapture = async () => {
    if (!draft.value || !['capturing', 'failed'].includes(draft.value.state)) return false;
    const current = draft.value;
    const saveGeneration = generation;
    const chosenKind = sourceKind.value;
    const chosenText = chosenKind === 'life_setup_text'
      ? typedText.value.slice(0, STORY_INGESTION_TEXT_MAX_LENGTH)
      : null;
    const body = {
      action: 'saveCapture', expectedRevision: current.revision, sourceKind: chosenKind,
      ...(chosenText !== null ? { typedText: chosenText } : {})
    };
    const send = () => api.fetchApi(`/api/story/ingestions/${current.id}`, { method: 'PATCH', body });
    try {
      const updated = await send();
      if (generation !== saveGeneration) return false;
      setDraft(updated);
      return true;
    } catch (reason: any) {
      if (generation !== saveGeneration || !open.value) return false;
      let failure = reason;
      if (isNetworkApiError(reason)) {
        // The request can reach the server even when its response is lost. Read
        // back first, then retry once only when the original mutation definitely
        // did not apply. This keeps revision-based capture saves idempotent.
        for (let recoveryAttempt = 0; recoveryAttempt < 2; recoveryAttempt += 1) {
          try {
            const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${current.id}`));
            if (generation !== saveGeneration || !open.value) return false;
            const applied = latest.revision > current.revision
              && latest.state === 'capturing'
              && latest.sourceKind === chosenKind
              && (chosenKind === 'life_setup_audio' || latest.typedText === chosenText);
            if (applied) {
              setDraft(latest);
              return true;
            }
            if (latest.revision !== current.revision || !['capturing', 'failed'].includes(latest.state)) {
              conflict.value = true;
              error.value = 'This draft changed elsewhere. Reload it before continuing.';
              return false;
            }
          } catch (recoveryReason: any) {
            failure = recoveryReason;
            break;
          }
          if (recoveryAttempt === 0) {
            try {
              const updated = await send();
              if (generation !== saveGeneration || !open.value) return false;
              setDraft(updated);
              return true;
            } catch (retryReason: any) {
              failure = retryReason;
              if (!isNetworkApiError(retryReason)) break;
            }
          }
        }
      }
      conflict.value = apiErrorStatus(failure) === 409;
      error.value = conflict.value
        ? 'This draft changed elsewhere. Reload it before continuing.'
        : isNetworkApiError(failure)
          ? 'Could not reach Life Setup. Your recording is still on this device—check your connection and try again.'
          : apiErrorMessage(failure, 'Could not save this draft.');
      return false;
    }
  };

  const replaceSource = async () => {
    if (!draft.value) return false;
    const current = draft.value;
    const replaceGeneration = generation;
    try {
      const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
        method: 'PATCH', body: {
          action: 'replaceSource', expectedRevision: current.revision, sourceKind: sourceKind.value,
          ...(sourceKind.value === 'life_setup_text' ? { typedText: typedText.value.slice(0, STORY_INGESTION_TEXT_MAX_LENGTH) } : {})
        }
      });
      if (generation !== replaceGeneration || !open.value) return false;
      setDraft(updated);
      error.value = null;
      return true;
    } catch (reason: any) {
      if (generation !== replaceGeneration || !open.value) return false;
      conflict.value = apiErrorStatus(reason) === 409;
      error.value = conflict.value ? 'This draft changed elsewhere. Reload it before continuing.' : apiErrorMessage(reason, 'Could not replace this draft.');
      return false;
    }
  };

  const processSource = async (take?: LifeSetupRecordingTake | null) => {
    if (!draft.value || processing.value || conflict.value) return false;
    processing.value = true;
    statusCheckAvailable.value = false;
    error.value = null;
    const requestGeneration = ++generation;
    const chosenKind = sourceKind.value;
    const chosenText = typedText.value.trim();
    if (chosenKind === 'life_setup_text' && !chosenText) {
      error.value = 'Write at least one memory or period to continue.';
      processing.value = false;
      return false;
    }
    if (chosenKind === 'life_setup_audio' && !take) {
      // Audio stays on its recording device, but the processed review is shared.
      // Resolve the server state before asking this device for a new recording.
      const recovered = await checkStatus();
      if (generation !== requestGeneration || !open.value) return false;
      if (recovered || draft.value?.state === 'processing' || statusCheckAvailable.value) return recovered;
      error.value = 'No recording is available on this device. Continue on the device you recorded on, or record here.';
      statusCheckAvailable.value = true;
      processing.value = false;
      return false;
    }
    const currentDraftId = draft.value.id;
    const canReuseAttempt = pendingAttempt?.draftId === currentDraftId
      && pendingAttempt.sourceKind === chosenKind
      && (chosenKind === 'life_setup_text'
        ? pendingAttempt.sourceText === chosenText
        : pendingAttempt.sourceTake?.blob === take?.blob);
    if (!canReuseAttempt) {
      const saved = await saveCapture();
      if (!saved || generation !== requestGeneration || !open.value) {
        processing.value = false;
        return false;
      }
      const savedDraft = draft.value!;
      pendingAttempt = {
        draftId: savedDraft.id,
        sourceKind: chosenKind,
        sourceText: chosenKind === 'life_setup_text' ? chosenText : null,
        sourceTake: chosenKind === 'life_setup_audio' ? take! : null,
        expectedRevision: savedDraft.revision,
        id: randomUUID()
      };
    }
    const attempt = pendingAttempt!;
    const form = new FormData();
    form.set('expectedRevision', String(attempt.expectedRevision));
    form.set('attemptId', attempt.id);
    form.set('sourceKind', attempt.sourceKind);
    if (attempt.sourceKind === 'life_setup_text') {
      form.set('text', attempt.sourceText!);
    } else {
      form.set('audio', attempt.sourceTake!.blob, recordingFilename(attempt.sourceTake!.mimeType));
    }
    const abort = new AbortController();
    processAbort = abort;
    try {
      const response = await api.fetchApi(`/api/story/ingestions/${attempt.draftId}/process`, { method: 'POST', body: form, signal: abort.signal });
      if (generation !== requestGeneration || !open.value) return false;
      const responseDraft = setDraft(response);
      if (responseDraft.state === 'processing') {
        await pollProcessingDraft(responseDraft.id, requestGeneration);
      }
      if (draft.value?.state === 'review' || draft.value?.state === 'failed' || draft.value?.state === 'committed') pendingAttempt = null;
      if (draft.value?.state === 'review') error.value = null;
      return draft.value?.state === 'review';
    } catch (reason: any) {
      if (generation !== requestGeneration || !open.value) return false;
      // One error, shown once processing settles: a server answer (e.g. 429) is kept as is; only a lost response
      // (no status) is described from the draft's settled state.
      const message = apiErrorMessage(reason, 'Could not prepare your draft.');
      try { await pollProcessingDraft(attempt.draftId, requestGeneration, apiErrorStatus(reason) ? message : null); } catch { /* fall through */ }
      if (generation === requestGeneration && open.value && !error.value && draft.value?.state !== 'review') error.value = message;
      if (draft.value?.state === 'review' || draft.value?.state === 'failed') pendingAttempt = null;
      return draft.value?.state === 'review';
    } finally {
      if (processAbort === abort) processAbort = null;
      if (generation === requestGeneration && draft.value?.state !== 'processing') processing.value = false;
    }
  };

  // Stops this device's request (an unfinished upload never reaches the provider) and returns the draft to capturing
  // with the source kept, so another take or edited text can be sent. A draft that finished meanwhile is shown as is.
  const cancelProcessing = async () => {
    if (!draft.value) return false;
    const draftId = draft.value.id;
    const cancelGeneration = ++generation;
    cancelPolling();
    processAbort?.abort();
    processAbort = null;
    pendingAttempt = null;
    try {
      const updated = await api.fetchApi(`/api/story/ingestions/${draftId}`, { method: 'PATCH', body: { action: 'cancelProcessing' } });
      if (generation !== cancelGeneration || !open.value) return false;
      setDraft(updated);
      error.value = null;
      statusCheckAvailable.value = false;
      return true;
    } catch (reason: any) {
      if (generation !== cancelGeneration || !open.value) return false;
      error.value = apiErrorMessage(reason, 'Could not cancel. Try again.');
      statusCheckAvailable.value = true;
      return false;
    } finally {
      if (generation === cancelGeneration) processing.value = false;
    }
  };

  const persistReview = (items: StoryIngestionItem[]) => {
    if (!draft.value || draft.value.state !== 'review' || !open.value) return Promise.resolve();
    const draftId = draft.value.id;
    const localItems = clonePlainData(items);
    const saveGeneration = generation;
    saveChain = saveChain.then(async () => {
      if (!ownsOpenDraft(saveGeneration, draftId) || draft.value?.state !== 'review' || conflict.value) return;
      saving.value = true;
      const current = draft.value;
      try {
        const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
          method: 'PATCH', body: { action: 'saveReview', expectedRevision: current.revision, items: localItems }
        });
        if (!ownsOpenDraft(saveGeneration, draftId)) return;
        setDraft(updated);
        error.value = null;
        reviewSaveFailed.value = false;
        problemItemIds.value = [];
      } catch (reason: any) {
        if (!ownsOpenDraft(saveGeneration, draftId)) return;
        reviewSaveFailed.value = true;
        error.value = apiErrorStatus(reason) === 409
          ? 'This draft was edited on another device. Your local edits are preserved.'
          : apiErrorMessage(reason, 'Could not save review changes.');
        if (apiErrorStatus(reason) === 409) conflict.value = true;
        throw reason;
      } finally {
        if (generation === saveGeneration) saving.value = false;
      }
    }).catch(() => undefined);
    return saveChain;
  };

  const addItem = async (kind: 'memory' | 'phase' = 'memory') => {
    if (!draft.value || draft.value.state !== 'review' || addingKind.value || committing.value || conflict.value) return null;
    const addGeneration = generation;
    const draftId = draft.value.id;
    addingKind.value = kind;
    try {
      try {
        await flushReview();
      } catch {
        return null;
      }
      if (!ownsOpenDraft(addGeneration, draftId)) return null;
      const current = draft.value;
      if (!current) return null;
      const operationId = pendingAdd?.draftId === current.id && pendingAdd.kind === kind
        ? pendingAdd.id
        : randomUUID();
      pendingAdd = { draftId: current.id, kind, id: operationId };
      try {
        const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
          method: 'PATCH',
          body: { action: 'addItem', expectedRevision: current.revision, operationId, kind }
        });
        if (!ownsOpenDraft(addGeneration, draftId)) return null;
        setDraft(updated);
        pendingAdd = null;
        return updated;
      } catch (reason: any) {
        if (!ownsOpenDraft(addGeneration, draftId)) return null;
        conflict.value = apiErrorStatus(reason) === 409;
        error.value = conflict.value ? 'This draft changed elsewhere. Reload it before continuing.' : apiErrorMessage(reason, 'Could not add item.');
        return null;
      }
    } finally {
      if (generation === addGeneration) addingKind.value = null;
    }
  };

  const scheduleReviewSave = (items: StoryIngestionItem[]) => {
    if (saveTimer) clearTimeout(saveTimer);
    pendingReviewSnapshot = clonePlainData(items);
    saveTimer = setTimeout(() => {
      saveTimer = null;
      const snapshot = pendingReviewSnapshot;
      pendingReviewSnapshot = null;
      if (snapshot) void persistReview(snapshot);
    }, 500);
  };

  const flushReview = async (items?: StoryIngestionItem[]) => {
    const hadPendingSave = !!saveTimer || !!pendingReviewSnapshot;
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
    }
    const snapshot = items ? clonePlainData(items) : pendingReviewSnapshot;
    pendingReviewSnapshot = null;
    await saveChain;
    if (snapshot && (hadPendingSave || !sameLifeSetupReviewInputs(snapshot, draft.value?.items ?? []))) await persistReview(snapshot);
    await saveChain;
    if (conflict.value) throw new Error('Draft conflict');
    if (reviewSaveFailed.value) throw new Error('Draft save failed');
  };

  const commit = async (items: StoryIngestionItem[]) => {
    if (!draft.value || committing.value) return null;
    const commitGeneration = generation;
    const draftId = draft.value.id;
    committing.value = true; error.value = null; lastCommitError.value = null;
    try {
      await flushReview(items);
      if (!ownsOpenDraft(commitGeneration, draftId)) return null;
      const current = draft.value;
      if (!current) return null;
      const confirmationId = pendingConfirmation?.draftId === current.id ? pendingConfirmation.id : randomUUID();
      pendingConfirmation = { draftId: current.id, id: confirmationId };
      persistRecovery(pendingConfirmation);
      const receipt = await api.fetchApi<NonNullable<StoryIngestionDraftV1['receipt']>>(`/api/story/ingestions/${current.id}/commit`, {
        method: 'POST', body: { expectedRevision: current.revision, confirmationId }
      });
      if (!ownsOpenDraft(commitGeneration, draftId)) return null;
      await reconcileReceipt(current.id, receipt);
      lastCommitError.value = null;
      return receipt;
    } catch (reason: any) {
      if (!ownsOpenDraft(commitGeneration, draftId)) return null;
      const errData = apiErrorDetails(reason);
      lastCommitError.value = reason;
      problemItemIds.value = Array.isArray(errData.itemIds) ? errData.itemIds.filter((id: unknown): id is string => typeof id === 'string') : [];
      error.value = apiErrorMessage(reason, 'Could not add these items.');
      return null;
    } finally {
      if (generation === commitGeneration) committing.value = false;
    }
  };

  const clearCommitError = () => {
    lastCommitError.value = null;
    problemItemIds.value = [];
    if (!conflict.value && !reviewSaveFailed.value) error.value = null;
  };

  const discard = async () => {
    const draftId = draft.value?.id;
    const discardGeneration = ++generation;
    processing.value = false;
    addingKind.value = null;
    statusCheckAvailable.value = false;
    cancelPolling();
    try {
      if (draftId) await api.fetchApi(`/api/story/ingestions/${draftId}`, { method: 'DELETE' });
      if (generation !== discardGeneration) return;
      if (saveTimer) clearTimeout(saveTimer);
      saveTimer = null;
      pendingReviewSnapshot = null;
      draft.value = null; pendingConfirmation = null; pendingAttempt = null; pendingAdd = null; open.value = false;
      await loadCapabilities();
    } catch (reason: any) {
      if (generation !== discardGeneration) return;
      error.value = apiErrorMessage(reason, 'Could not discard this draft.');
      if (draftId) {
        try { setDraft(await api.fetchApi(`/api/story/ingestions/${draftId}`)); } catch { /* keep the local draft and error */ }
      }
    }
  };

  const closeFlow = () => {
    open.value = false;
    generation += 1;
    cancelPolling();
    processing.value = false;
    committing.value = false;
    saving.value = false;
    addingKind.value = null;
    statusCheckAvailable.value = false;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    pendingReviewSnapshot = null;
  };

  watch(user, (current, previous) => {
    const currentId = accountId(current);
    const previousId = accountId(previous);
    if (!previousId) {
      if (currentId) void recoverPendingCommit();
      return;
    }
    if (currentId === previousId) return;
    generation += 1;
    cancelPolling();
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    pendingReviewSnapshot = null;
    draft.value = null;
    capabilities.value = null;
    typedText.value = '';
    pendingConfirmation = null;
    pendingAttempt = null;
    pendingAdd = null;
    processing.value = false;
    committing.value = false;
    saving.value = false;
    addingKind.value = null;
    statusCheckAvailable.value = false;
    error.value = null;
    lastCommitError.value = null;
    conflict.value = false;
    reviewSaveFailed.value = false;
    problemItemIds.value = [];
    open.value = false;
    if (currentId) void recoverPendingCommit();
  });
  let remoteCheckTimer: ReturnType<typeof setInterval> | null = null;
  const stopRemoteChecks = () => {
    if (remoteCheckTimer) clearInterval(remoteCheckTimer);
    remoteCheckTimer = null;
  };
  const startRemoteChecks = () => {
    stopRemoteChecks();
    if (open.value) remoteCheckTimer = setInterval(onResume, 15_000);
  };
  const dispose = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    pendingReviewSnapshot = null;
    cancelPolling();
    stopRemoteChecks();
    generation += 1;
    if (typeof window !== 'undefined') window.removeEventListener('focus', onResume);
    if (typeof document !== 'undefined') document.removeEventListener('visibilitychange', onResume);
  };
  const onResume = () => {
    if (document.visibilityState === 'visible') void checkForRemoteChanges();
  };
  if (options.registerLifecycle !== false) onMounted(() => {
    void recoverPendingCommit();
    window.addEventListener('focus', onResume);
    document.addEventListener('visibilitychange', onResume);
    startRemoteChecks();
  });
  if (options.registerLifecycle !== false) watch(open, () => {
    if (typeof window !== 'undefined') startRemoteChecks();
  });
  if (options.registerLifecycle !== false) onBeforeUnmount(dispose);
  return { capabilities, draft, open, sourceKind, typedText, processing, committing, saving, addingKind, error, lastCommitError, conflict, problemItemIds, statusCheckAvailable,
    loadCapabilities, applyCapabilities, openFlow, closeFlow, reloadLatest, saveCapture, replaceSource, processSource,
    cancelProcessing, scheduleReviewSave, flushReview, commit, clearCommitError, discard, addItem, checkStatus, checkForRemoteChanges, recoverPendingCommit };
}
