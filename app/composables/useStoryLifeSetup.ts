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

function recordingFilename(mimeType: string) {
  const mime = mimeType.toLowerCase().split(';', 1)[0];
  if (mime === 'audio/aac') return 'life-setup.aac';
  if (mime === 'audio/ogg') return 'life-setup.ogg';
  if (mime === 'audio/mp4' || mime === 'audio/m4a' || mime === 'audio/x-m4a') return 'life-setup.m4a';
  return 'life-setup.webm';
}

export function useStoryLifeSetup(options: { onCommitted?: (canonicalIds: string[]) => Promise<void> | void } = {}) {
  const api = useAppApi();
  const capabilities = shallowRef<ReturnType<typeof storyIngestionCapabilitiesSchema.parse> | null>(null);
  const draft = shallowRef<StoryIngestionDraftV1 | null>(null);
  const open = ref(false);
  const sourceKind = ref<StoryIngestionSourceKind>('life_setup_text');
  const typedText = ref('');
  const processing = ref(false);
  const committing = ref(false);
  const saving = ref(false);
  const error = ref<string | null>(null);
  const conflict = ref(false);
  const reviewSaveFailed = ref(false);
  const problemItemIds = ref<string[]>([]);
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let saveChain: Promise<void> = Promise.resolve();
  let generation = 0;
  let pendingConfirmation: { draftId: string; id: string } | null = null;
  let pendingAttempt: { key: string; id: string } | null = null;
  let pollCancel: (() => void) | null = null;

  const setDraft = (value: unknown) => {
    draft.value = storyIngestionDraftV1Schema.parse(value);
    sourceKind.value = draft.value.sourceKind;
    if (draft.value.typedText != null) typedText.value = draft.value.typedText;
    if (draft.value.state === 'committed' && draft.value.receipt) {
      const receipt = draft.value.receipt;
      open.value = false;
      pendingConfirmation = null;
      void Promise.allSettled([
        (async () => { await options.onCommitted?.(receipt.items.map((item) => item.canonicalId)); })(),
        loadCapabilities()
      ]);
    }
  };

  const loadCapabilities = async () => {
    try {
      capabilities.value = storyIngestionCapabilitiesSchema.parse(await api.fetchApi('/api/story/ingestions/capabilities'));
      return capabilities.value;
    } catch {
      capabilities.value = null;
      return null;
    }
  };

  const pollProcessingDraft = async (draftId: string, requestGeneration: number) => {
    if (pollCancel) pollCancel();
    let cancelled = false;
    pollCancel = () => { cancelled = true; };
    const maxPollMs = 120_000;
    const startTime = Date.now();
    let delay = 2_000;
    while (!cancelled && open.value && generation === requestGeneration && Date.now() - startTime < maxPollMs) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (cancelled || !open.value || generation !== requestGeneration) return;
      try {
        const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${draftId}`));
        if (cancelled || !open.value || generation !== requestGeneration) return;
        setDraft(latest);
        if (latest.state !== 'processing') {
          if (latest.state === 'review' || latest.state === 'failed') pendingAttempt = null;
          return;
        }
      } catch { /* continue polling until terminal or timeout */ }
      delay = 5_000;
    }
  };

  const openFlow = async () => {
    error.value = null; conflict.value = false; reviewSaveFailed.value = false; problemItemIds.value = [];
    const openGeneration = ++generation;
    const caps = capabilities.value ?? await loadCapabilities();
    if (!caps || generation !== openGeneration) return false;
    if (caps.activeDraft) {
      const active = await api.fetchApi(`/api/story/ingestions/${caps.activeDraft.id}`);
      if (generation !== openGeneration) return false;
      setDraft(active);
      if (draft.value?.state === 'processing') {
        void pollProcessingDraft(draft.value.id, openGeneration);
      }
    } else {
      if (!caps.available) return false;
      const created = await api.fetchApi('/api/story/ingestions', {
        method: 'POST', body: { requestId: crypto.randomUUID(), sourceKind: sourceKind.value }
      });
      if (generation !== openGeneration) return false;
      setDraft(created);
    }
    open.value = true;
    return true;
  };

  const reloadLatest = async () => {
    if (!draft.value) return;
    const reloadGeneration = generation;
    const latest = await api.fetchApi(`/api/story/ingestions/${draft.value.id}`);
    if (generation !== reloadGeneration || !open.value) return;
    setDraft(latest);
    conflict.value = false; reviewSaveFailed.value = false; error.value = null;
    problemItemIds.value = [];
  };

  const saveCapture = async () => {
    if (!draft.value || !['capturing', 'failed'].includes(draft.value.state)) return false;
    const current = draft.value;
    const saveGeneration = generation;
    try {
      const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
        method: 'PATCH', body: {
          action: 'saveCapture', expectedRevision: current.revision, sourceKind: sourceKind.value,
          ...(sourceKind.value === 'life_setup_text' ? { typedText: typedText.value.slice(0, STORY_INGESTION_TEXT_MAX_LENGTH) } : {})
        }
      });
      if (generation !== saveGeneration) return false;
      setDraft(updated);
      return true;
    } catch (reason: any) {
      conflict.value = reason?.statusCode === 409;
      error.value = conflict.value ? 'This draft changed elsewhere. Reload it before continuing.' : (reason?.statusMessage ?? reason?.message ?? 'Could not save this draft.');
      return false;
    }
  };

  const replaceSource = async () => {
    if (!draft.value) return;
    const current = draft.value;
    const replaceGeneration = generation;
    try {
      const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
        method: 'PATCH', body: {
          action: 'replaceSource', expectedRevision: current.revision, sourceKind: sourceKind.value,
          ...(sourceKind.value === 'life_setup_text' ? { typedText: typedText.value.slice(0, STORY_INGESTION_TEXT_MAX_LENGTH) } : {})
        }
      });
      if (generation !== replaceGeneration || !open.value) return;
      setDraft(updated);
      error.value = null;
    } catch (reason: any) {
      conflict.value = reason?.statusCode === 409;
      error.value = conflict.value ? 'This draft changed elsewhere. Reload it before continuing.' : (reason?.statusMessage ?? reason?.message ?? 'Could not replace this draft.');
    }
  };

  const processSource = async (take?: LifeSetupRecordingTake | null) => {
    if (!draft.value || processing.value) return false;
    processing.value = true;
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
      error.value = 'Record something before creating a draft.';
      processing.value = false;
      return false;
    }
    const saved = await saveCapture();
    if (!saved || generation !== requestGeneration || !open.value) {
      processing.value = false;
      return false;
    }
    const current = draft.value!;
    const attemptKey = `${current.id}:${current.revision}:${chosenKind}`;
    const attemptId = pendingAttempt?.key === attemptKey ? pendingAttempt.id : crypto.randomUUID();
    pendingAttempt = { key: attemptKey, id: attemptId };
    const form = new FormData();
    form.set('expectedRevision', String(current.revision));
    form.set('attemptId', attemptId);
    form.set('sourceKind', chosenKind);
    if (chosenKind === 'life_setup_text') {
      form.set('text', chosenText);
    } else {
      form.set('audio', take!.blob, recordingFilename(take!.mimeType));
    }
    try {
      const response = await api.fetchApi(`/api/story/ingestions/${current.id}/process`, { method: 'POST', body: form });
      if (generation !== requestGeneration || !open.value) return false;
      setDraft(response);
      pendingAttempt = null;
      return draft.value?.state === 'review';
    } catch (reason: any) {
      const errData = reason?.data ?? reason?.response?._data;
      error.value = errData?.statusMessage ?? reason?.statusMessage ?? reason?.message ?? 'Could not prepare your draft.';
      try { await pollProcessingDraft(current.id, requestGeneration); } catch { /* keep the actionable original error */ }
      if (draft.value?.state === 'review' || draft.value?.state === 'failed') pendingAttempt = null;
      return draft.value?.state === 'review';
    } finally {
      if (generation === requestGeneration && draft.value?.state !== 'processing') processing.value = false;
    }
  };

  const persistReview = (items: StoryIngestionItem[]) => {
    if (!draft.value || draft.value.state !== 'review') return Promise.resolve();
    const localItems = clonePlainData(items);
    const saveGeneration = generation;
    saveChain = saveChain.then(async () => {
      if (!draft.value || conflict.value || generation !== saveGeneration) return;
      saving.value = true;
      const current = draft.value;
      try {
        const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
          method: 'PATCH', body: { action: 'saveReview', expectedRevision: current.revision, items: localItems }
        });
        if (generation !== saveGeneration || !open.value) return;
        setDraft(updated);
        error.value = null;
        reviewSaveFailed.value = false;
      } catch (reason: any) {
        reviewSaveFailed.value = true;
        error.value = reason?.statusCode === 409
          ? 'This draft was edited on another device. Your local edits are preserved.'
          : (reason?.statusMessage ?? reason?.message ?? 'Could not save review changes.');
        if (reason?.statusCode === 409) conflict.value = true;
        throw reason;
      } finally { saving.value = false; }
    }).catch(() => undefined);
    return saveChain;
  };

  const addItem = async (kind: 'memory' | 'phase' = 'memory') => {
    if (!draft.value || draft.value.state !== 'review' || saving.value) return null;
    await flushReview();
    const current = draft.value;
    const addGeneration = generation;
    try {
      const updated = await api.fetchApi(`/api/story/ingestions/${current.id}`, {
        method: 'PATCH',
        body: { action: 'addItem', expectedRevision: current.revision, kind }
      });
      if (generation !== addGeneration || !open.value) return null;
      setDraft(updated);
      return updated;
    } catch (reason: any) {
      conflict.value = reason?.statusCode === 409;
      const errData = reason?.data ?? reason?.response?._data;
      error.value = conflict.value ? 'This draft changed elsewhere. Reload it before continuing.' : (errData?.statusMessage ?? reason?.statusMessage ?? reason?.message ?? 'Could not add item.');
      return null;
    }
  };

  const scheduleReviewSave = (items: StoryIngestionItem[]) => {
    problemItemIds.value = [];
    if (saveTimer) clearTimeout(saveTimer);
    const snapshot = clonePlainData(items);
    saveTimer = setTimeout(() => { saveTimer = null; void persistReview(snapshot); }, 500);
  };

  const flushReview = async (items?: StoryIngestionItem[]) => {
    if (saveTimer) { clearTimeout(saveTimer); saveTimer = null; if (items) await persistReview(items); }
    await saveChain;
    if (conflict.value) throw new Error('Draft conflict');
    if (reviewSaveFailed.value) throw new Error('Draft save failed');
  };

  const commit = async (items: StoryIngestionItem[]) => {
    if (!draft.value || committing.value) return null;
    committing.value = true; error.value = null;
    try {
      await flushReview(items);
      const current = draft.value;
      const confirmationId = pendingConfirmation?.draftId === current.id ? pendingConfirmation.id : crypto.randomUUID();
      pendingConfirmation = { draftId: current.id, id: confirmationId };
      const commitGeneration = generation;
      const receipt = await api.fetchApi<{ items: Array<{ canonicalId: string }> }>(`/api/story/ingestions/${current.id}/commit`, {
        method: 'POST', body: { expectedRevision: current.revision, confirmationId }
      });
      if (generation !== commitGeneration || !open.value) return null;
      pendingConfirmation = null;
      open.value = false; generation += 1;
      await Promise.allSettled([
        (async () => { await options.onCommitted?.(receipt.items.map((item) => item.canonicalId)); })(),
        loadCapabilities()
      ]);
      return receipt;
    } catch (reason: any) {
      const errData = reason?.data ?? reason?.response?._data;
      problemItemIds.value = Array.isArray(errData?.itemIds) ? errData.itemIds.filter((id: unknown): id is string => typeof id === 'string') : [];
      error.value = errData?.statusMessage ?? reason?.statusMessage ?? reason?.message ?? 'Could not add these items.';
      return null;
    } finally { committing.value = false; }
  };

  const discard = async () => {
    const draftId = draft.value?.id;
    generation += 1; processing.value = false;
    if (pollCancel) { pollCancel(); pollCancel = null; }
    try {
      if (draftId) await api.fetchApi(`/api/story/ingestions/${draftId}`, { method: 'DELETE' });
      draft.value = null; pendingConfirmation = null; pendingAttempt = null; open.value = false;
      await loadCapabilities();
    } catch (reason: any) {
      error.value = reason?.statusMessage ?? reason?.message ?? 'Could not discard this draft.';
      if (draftId) {
        try { setDraft(await api.fetchApi(`/api/story/ingestions/${draftId}`)); } catch { /* keep the local draft and error */ }
      }
    }
  };

  const closeFlow = () => {
    open.value = false;
    generation += 1;
    if (pollCancel) { pollCancel(); pollCancel = null; }
  };

  const user = useSupabaseUser();
  watch(user, (current, previous) => {
    if (!previous?.id || current?.id === previous.id) return;
    generation += 1;
    if (pollCancel) { pollCancel(); pollCancel = null; }
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    draft.value = null;
    capabilities.value = null;
    typedText.value = '';
    pendingConfirmation = null;
    pendingAttempt = null;
    processing.value = false;
    committing.value = false;
    saving.value = false;
    open.value = false;
  });
  onBeforeUnmount(() => {
    if (saveTimer) clearTimeout(saveTimer);
    if (pollCancel) { pollCancel(); pollCancel = null; }
    generation += 1;
  });
  return { capabilities, draft, open, sourceKind, typedText, processing, committing, saving, error, conflict, problemItemIds,
    loadCapabilities, openFlow, closeFlow, reloadLatest, saveCapture, replaceSource, processSource,
    scheduleReviewSave, flushReview, commit, discard, addItem };
}
