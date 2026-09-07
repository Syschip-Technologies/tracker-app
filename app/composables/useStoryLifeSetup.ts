import {
  STORY_INGESTION_TEXT_MAX_LENGTH,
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

  const setDraft = (value: unknown) => {
    draft.value = storyIngestionDraftV1Schema.parse(value);
    sourceKind.value = draft.value.sourceKind;
    if (draft.value.typedText != null) typedText.value = draft.value.typedText;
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

  const openFlow = async () => {
    error.value = null; conflict.value = false; reviewSaveFailed.value = false; problemItemIds.value = [];
    const openGeneration = ++generation;
    const caps = capabilities.value ?? await loadCapabilities();
    if (!caps || generation !== openGeneration) return false;
    if (caps.activeDraft) {
      const active = await api.fetchApi(`/api/story/ingestions/${caps.activeDraft.id}`);
      if (generation !== openGeneration) return false;
      setDraft(active);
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

  const pollAfterUncertainResponse = async (draftId: string, requestGeneration: number) => {
    for (const delay of [2_000, 3_000, 5_000, 5_000]) {
      await new Promise((resolve) => setTimeout(resolve, delay));
      if (!open.value || generation !== requestGeneration) return;
      const latest = storyIngestionDraftV1Schema.parse(await api.fetchApi(`/api/story/ingestions/${draftId}`));
      if (!open.value || generation !== requestGeneration) return;
      setDraft(latest);
      if (latest.state !== 'processing') return;
    }
  };

  const processSource = async (take?: LifeSetupRecordingTake | null) => {
    if (!draft.value || processing.value) return false;
    if (sourceKind.value === 'life_setup_text' && !typedText.value.trim()) {
      error.value = 'Write at least one memory or period to continue.';
      return false;
    }
    if (sourceKind.value === 'life_setup_audio' && !take) {
      error.value = 'Record something before creating a draft.';
      return false;
    }
    if (!(await saveCapture())) return false;
    const current = draft.value;
    const attemptKey = `${current.id}:${current.revision}:${sourceKind.value}`;
    const attemptId = pendingAttempt?.key === attemptKey ? pendingAttempt.id : crypto.randomUUID();
    pendingAttempt = { key: attemptKey, id: attemptId };
    const form = new FormData();
    form.set('expectedRevision', String(current.revision));
    form.set('attemptId', attemptId);
    form.set('sourceKind', sourceKind.value);
    if (sourceKind.value === 'life_setup_text') {
      const text = typedText.value.trim();
      form.set('text', text);
    } else {
      form.set('audio', take!.blob, recordingFilename(take!.mimeType));
    }
    processing.value = true; error.value = null;
    const requestGeneration = ++generation;
    try {
      const response = await api.fetchApi(`/api/story/ingestions/${current.id}/process`, { method: 'POST', body: form });
      if (generation !== requestGeneration || !open.value) return false;
      setDraft(response);
      pendingAttempt = null;
      return draft.value?.state === 'review';
    } catch (reason: any) {
      error.value = reason?.statusMessage ?? reason?.message ?? 'Could not prepare your draft.';
      try { await pollAfterUncertainResponse(current.id, requestGeneration); } catch { /* keep the actionable original error */ }
      if (draft.value?.state === 'review' || draft.value?.state === 'failed') pendingAttempt = null;
      return draft.value?.state === 'review';
    } finally {
      if (generation === requestGeneration) processing.value = false;
    }
  };

  const persistReview = (items: StoryIngestionItem[]) => {
    if (!draft.value || draft.value.state !== 'review') return Promise.resolve();
    const localItems = structuredClone(items);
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

  const scheduleReviewSave = (items: StoryIngestionItem[]) => {
    problemItemIds.value = [];
    if (saveTimer) clearTimeout(saveTimer);
    const snapshot = structuredClone(items);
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
      problemItemIds.value = Array.isArray(reason?.data?.itemIds) ? reason.data.itemIds.filter((id: unknown): id is string => typeof id === 'string') : [];
      error.value = reason?.statusMessage ?? reason?.message ?? 'Could not add these items.';
      return null;
    } finally { committing.value = false; }
  };

  const discard = async () => {
    const draftId = draft.value?.id;
    generation += 1; processing.value = false;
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

  const closeFlow = () => { open.value = false; generation += 1; };

  const user = useSupabaseUser();
  watch(user, (current, previous) => {
    if (!previous?.id || current?.id === previous.id) return;
    generation += 1;
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = null;
    draft.value = null;
    capabilities.value = null;
    pendingConfirmation = null;
    pendingAttempt = null;
    processing.value = false;
    committing.value = false;
    saving.value = false;
    open.value = false;
  });
  onBeforeUnmount(() => { if (saveTimer) clearTimeout(saveTimer); generation += 1; });
  return { capabilities, draft, open, sourceKind, typedText, processing, committing, saving, error, conflict, problemItemIds,
    loadCapabilities, openFlow, closeFlow, reloadLatest, saveCapture, replaceSource, processSource,
    scheduleReviewSave, flushReview, commit, discard };
}
