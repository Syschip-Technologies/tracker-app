<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  STORY_INGESTION_BLOCKING_ISSUES,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  clonePlainData,
  deriveItemSemanticIssues,
  type StoryIngestionDraftV1,
  type StoryIngestionIssueCode,
  type StoryIngestionItem,
  type StoryIngestionSourceKind
} from '~~/lib/domain/storyIngestion';
import {
  formatStoryDateInput,
  projectStoryDate,
  type StoryDateInput
} from '~~/lib/domain/storyDates';
import { evaluateStoryPhaseRules, type StoryPhaseDraft } from '~~/lib/domain/storyPhaseRules';
import { useLifeSetupRecorder, type LifeSetupRecordingTake } from '~/composables/useLifeSetupRecorder';
import { reconcileLifeSetupReviewItems } from '~/utils/lifeSetupReview';
import { evaluateStorySetupQuota } from '~/utils/storySetupQuota';
import { todayKey } from '~/utils/dates';
import { isValidStoryDateValue } from '~~/lib/domain/storyDates';

const props = defineProps<{
  draft: StoryIngestionDraftV1;
  categories: StoryCategory[];
  phases: StoryPhase[];
  events: StoryEvent[];
  processing: boolean;
  committing: boolean;
  addingKind?: 'memory' | 'phase' | null;
  statusCheckAvailable?: boolean;
  conflict: boolean;
  problemItemIds?: string[];
  error?: string | null;
  commitRetryAvailable?: boolean;
  storyUsage?: number | null;
  storyLimit?: number | null;
  mobile?: boolean;
}>();
const sourceKind = defineModel<StoryIngestionSourceKind>('sourceKind', { required: true });
const typedText = defineModel<string>('typedText', { required: true });
const { storyBirthDate, setStoryBirthDate, persistNow } = useUserPreferences();
const birthDateDraft = ref(storyBirthDate.value ?? '');
const birthDateTouched = ref(false);
const birthDateSaving = ref(false);
const birthDateError = ref<string | null>(null);
const birthDateValid = computed(() => (
  !!birthDateDraft.value && (
    isValidStoryDateValue(birthDateDraft.value, 'day')
    && birthDateDraft.value >= '1900-01-01'
    && birthDateDraft.value <= todayKey()
  )
));
const birthDateInvalid = computed(() => birthDateTouched.value && !birthDateValid.value);

watch(storyBirthDate, (val) => {
  if (!birthDateTouched.value) birthDateDraft.value = val ?? '';
});

async function saveBirthDateIfChanged() {
  if (!birthDateValid.value) return false;
  setStoryBirthDate(birthDateDraft.value);
  birthDateSaving.value = true;
  const saved = await persistNow({ storyBirthDate: birthDateDraft.value }).catch(() => false);
  birthDateSaving.value = false;
  birthDateError.value = saved ? null : 'Could not save your birth date. Check your connection and try again.';
  return saved;
}

async function requireSavedBirthDate() {
  birthDateTouched.value = true;
  if (!birthDateValid.value) {
    birthDateError.value = 'Choose a valid birth date before continuing.';
    return false;
  }
  return await saveBirthDateIfChanged();
}
const emit = defineEmits<{
  close: [];
  'save-capture': [];
  'save-later': [items: StoryIngestionItem[] | null];
  process: [take: LifeSetupRecordingTake | null];
  'save-review': [items: StoryIngestionItem[]];
  commit: [items: StoryIngestionItem[]];
  discard: [];
  reload: [];
  'replace-source': [items: StoryIngestionItem[], take: LifeSetupRecordingTake | null];
  'add-item': [kind: 'memory' | 'phase'];
  'check-status': [];
  upgrade: [];
}>();

const recorder = useLifeSetupRecorder();
const items = ref<StoryIngestionItem[]>(clonePlainData(props.draft.items));
let knownReviewItemIds = new Set(props.draft.items.map((item) => item.id));
const editingId = ref<string | null>(null);
const exitChoiceOpen = ref(false);
const discardConfirmOpen = ref(false);
const pendingKindChange = ref<{ id: string; kind: 'phase' | 'memory' } | null>(null);
let suppressCloseUntil = 0;

function keepEditing() {
  suppressCloseUntil = Date.now() + 600;
  exitChoiceOpen.value = false;
}

watch([exitChoiceOpen, discardConfirmOpen, pendingKindChange], ([exitOpen, discardOpen, pendingKind], [prevExit, prevDiscard, prevKind]) => {
  if ((!exitOpen && prevExit) || (!discardOpen && prevDiscard) || (!pendingKind && prevKind)) {
    suppressCloseUntil = Date.now() + 600;
  }
});
let applyingServerDraft = false;

type SetupStep = 'share' | 'review';
type ReviewedSource = {
  kind: StoryIngestionSourceKind;
  text: string;
  birthDate: string;
  recording: Blob | null;
};

const activeStep = ref<SetupStep>(props.draft.state === 'review' || props.draft.state === 'committed' ? 'review' : 'share');
const reviewedSource = shallowRef<ReviewedSource | null>(null);

function captureSource(): ReviewedSource {
  return {
    kind: sourceKind.value,
    text: typedText.value,
    birthDate: birthDateDraft.value,
    recording: recorder.take.value?.blob ?? null
  };
}

const sourceChangedSinceReview = computed(() => {
  const reviewed = reviewedSource.value;
  if (!reviewed) return false;
  if (reviewed.kind !== sourceKind.value || reviewed.birthDate !== birthDateDraft.value) return true;
  if (sourceKind.value === 'life_setup_text') return reviewed.text !== typedText.value;
  return reviewed.recording !== (recorder.take.value?.blob ?? null);
});
const canReuseReview = computed(() => !!reviewedSource.value && !sourceChangedSinceReview.value);
const sourceReady = computed(() => sourceKind.value === 'life_setup_text'
  ? !!typedText.value.trim()
  : !!recorder.take.value);
const canContinueFromShare = computed(() => birthDateValid.value
  && !birthDateSaving.value
  && (canReuseReview.value || sourceReady.value));
const shareActionLabel = computed(() => {
  if (!reviewedSource.value) return 'Create draft';
  return sourceChangedSinceReview.value ? 'Update review' : 'Review';
});

watch([() => props.draft.id, () => props.draft.revision, () => props.draft.state, () => props.conflict],
  ([draftId, , state, conflict], [previousDraftId, , previousState, previousConflict]) => {
  const replaceAll = draftId !== previousDraftId
    || (state === 'review' && previousState !== 'review')
    || (previousConflict && !conflict);
  applyingServerDraft = true;
  if (replaceAll || state === 'review') {
    const reconciled = reconcileLifeSetupReviewItems({
      localItems: items.value,
      serverItems: props.draft.items,
      knownItemIds: knownReviewItemIds,
      replaceAll
    });
    items.value = reconciled.items;
    if (replaceAll) knownReviewItemIds = new Set();
    for (const item of props.draft.items) knownReviewItemIds.add(item.id);
    if (editingId.value && !items.value.some((item) => item.id === editingId.value)) editingId.value = null;
    if (reconciled.newItemId) editingId.value = reconciled.newItemId;
  }
  queueMicrotask(() => { applyingServerDraft = false; });
}, { flush: 'sync' });
watch(items, (next) => {
  if (applyingServerDraft || props.draft.state !== 'review') return;
  if (next.some((item) => refreshIssues(item))) return;
  emit('save-review', clonePlainData(next));
}, { deep: true });

const step = computed(() => activeStep.value);
const selectedCount = computed(() => items.value.filter((item) => item.included).length);
const excludedCount = computed(() => items.value.length - selectedCount.value);
const commitActionLabel = computed(() => {
  const count = selectedCount.value;
  const itemLabel = `${count} ${count === 1 ? 'item' : 'items'}`;
  return props.mobile ? `Add ${itemLabel}` : `Add ${itemLabel} to My Story`;
});
const quota = computed(() => evaluateStorySetupQuota(selectedCount.value, props.storyUsage, props.storyLimit));
const quotaReady = computed(() => quota.value.ready);
const remainingCapacity = computed(() => quota.value.remaining);
const quotaOverage = computed(() => quota.value.overage);
const quotaBlocksCommit = computed(() => quota.value.blocksCommit);
const projectedStoryUsage = computed(() => Number(props.storyUsage ?? 0) + selectedCount.value);
const selectedPhaseDrafts = computed(() => items.value.flatMap((item): StoryPhaseDraft[] => {
  if (!item.included || item.kind !== 'phase' || !item.startDate) return [];
  return [{
    id: item.canonicalId,
    startDate: projectStoryDate(item.startDate, 'start'),
    startDatePrecision: item.startDate.precision,
    startDateApproximate: item.startDate.approximate,
    endDate: item.phaseEndState === 'ended' && item.endDate ? projectStoryDate(item.endDate, 'end', todayKey()) : null,
    endDatePrecision: item.phaseEndState === 'ended' ? item.endDate?.precision ?? null : null,
    endDateApproximate: item.phaseEndState === 'ended' ? item.endDate?.approximate ?? false : false
  }];
}));
const phaseConflictIds = computed(() => new Set<string>(selectedPhaseDrafts.value.filter((candidate) => evaluateStoryPhaseRules({
  phases: [...props.phases, ...selectedPhaseDrafts.value],
  phaseId: candidate.id,
  draft: candidate,
  todayDate: todayKey()
}).blockingMessage).map((candidate) => candidate.id).filter((id): id is string => typeof id === 'string')));
const selectedHaveIssues = computed(() => items.value.some((item) => item.included && (
  item.issues.some((issue) => STORY_INGESTION_BLOCKING_ISSUES.has(issue)) || phaseConflictIds.value.has(item.canonicalId)
)));
const canCommit = computed(() => selectedCount.value > 0 && !selectedHaveIssues.value && !quotaBlocksCommit.value
  && !props.processing && !props.committing && !props.addingKind && !props.conflict
  && (!props.error || props.commitRetryAvailable));
const nearTextLimit = computed(() => typedText.value.length >= STORY_INGESTION_TEXT_MAX_LENGTH - 1000);
const expiryLabel = computed(() => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(props.draft.expiresAt)));
const exitDescription = computed(() => recorder.take.value
  ? `Your draft stays available until ${expiryLabel.value}, but this recording is only on this device and will be removed when you leave.`
  : `You can return to this draft until ${expiryLabel.value}.`);
const categoryOptions = computed(() => [
  { label: 'No category', value: null },
  ...props.categories.filter((category) => category.enabled).map((category) => ({ label: category.label, value: category.id }))
]);
const mobileDialogUi = {
  overlay: 'z-[130]',
  content: 'z-[131] w-[min(calc(100vw-2rem),22rem)] max-w-none rounded-[var(--mobile-surface-radius)]',
  header: 'p-4 pb-2',
  body: 'px-4 py-2 text-sm leading-relaxed',
  footer: 'p-4 pt-3'
};

const issueLabels: Record<StoryIngestionIssueCode, string> = {
  unknown_date: 'Add a date or exclude this item.',
  contradictory_dates: 'The end date is before the start date.',
  unknown_phase_end: 'Choose whether this phase ended or is ongoing.',
  duplicate_candidate: 'This proposal duplicates another proposal.',
  possible_existing_duplicate: 'May already exist in My Story.',
  phase_overlap: 'This conflicts with other selected phases.',
  invalid_title: 'Add a valid title.', invalid_description: 'Shorten the description.',
  invalid_category: 'Choose an available category.', invalid_date: 'Correct this date.',
  future_date: 'Completed history cannot be wholly in the future.',
  relative_date_needs_context: 'This relative date needs more context.',
  items_omitted: 'Some source material was omitted.', partial_extraction: 'Some proposals could not be prepared.'
};

function itemDateLabel(item: StoryIngestionItem) {
  if (item.kind === 'memory') return item.eventDate ? formatStoryDateInput(item.eventDate) : 'Date unknown';
  const start = item.startDate ? formatStoryDateInput(item.startDate) : 'Start unknown';
  if (item.phaseEndState === 'ongoing') return `${start}–Present`;
  if (item.phaseEndState !== 'ended') return `${start}–End not sure`;
  return `${start}–${item.endDate ? formatStoryDateInput(item.endDate) : 'End unknown'}`;
}

const itemCategory = (id?: string | null) => props.categories.find((c) => c.id === id);
const allSelected = computed(() => items.value.length > 0 && items.value.every((item) => item.included));
function toggleSelectAll() {
  const target = !allSelected.value;
  for (const item of items.value) {
    item.included = target;
  }
}

function formatAudioTimestamp(ms?: number | null) {
  if (ms == null) return '';
  const mins = Math.floor(ms / 60000);
  const secs = String(Math.floor((ms % 60000) / 1000)).padStart(2, '0');
  return `${mins}:${secs}`;
}

function itemIssuesText(item: StoryIngestionItem): string {
  const issues = item.issues.map((issue) => issueLabels[issue]);
  if (phaseConflictIds.value.has(item.canonicalId) || props.problemItemIds?.includes(item.id)) {
    issues.push('This conflicts with selected or existing Story items.');
  }
  return issues.join(' ');
}

function removeItem(id: string) {
  const index = items.value.findIndex((item) => item.id === id);
  if (index !== -1) {
    if (editingId.value === id) {
      editingId.value = null;
    }
    items.value.splice(index, 1);
  }
}

const editingSnapshot = ref<StoryIngestionItem | null>(null);

watch(editingId, (newId) => {
  if (newId) {
    const target = items.value.find((item) => item.id === newId);
    editingSnapshot.value = target ? clonePlainData(target) : null;
  } else {
    editingSnapshot.value = null;
  }
}, { immediate: true });

function isSameDateInput(a?: StoryDateInput | null, b?: StoryDateInput | null) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return a.value === b.value && a.precision === b.precision && Boolean(a.approximate) === Boolean(b.approximate);
}

const hasEditingChanges = computed(() => {
  if (!editingId.value || !editingSnapshot.value) return false;
  const current = items.value.find((item) => item.id === editingId.value);
  if (!current) return false;
  const snap = editingSnapshot.value;
  return current.title !== snap.title
    || current.kind !== snap.kind
    || current.phaseEndState !== snap.phaseEndState
    || current.categoryId !== snap.categoryId
    || (current.description || null) !== (snap.description || null)
    || !isSameDateInput(current.eventDate, snap.eventDate)
    || !isSameDateInput(current.startDate, snap.startDate)
    || !isSameDateInput(current.endDate, snap.endDate);
});

function cancelEditing(item: StoryIngestionItem) {
  if (editingSnapshot.value) {
    const snap = clonePlainData(editingSnapshot.value);
    item.title = snap.title;
    item.kind = snap.kind;
    item.eventDate = snap.eventDate;
    item.startDate = snap.startDate;
    item.endDate = snap.endDate;
    item.phaseEndState = snap.phaseEndState;
    item.categoryId = snap.categoryId;
    item.description = snap.description;
    refreshIssues(item);
  }
  editingId.value = null;
}

const sortedItems = computed(() => {
  const newItems: StoryIngestionItem[] = [];
  const existing: StoryIngestionItem[] = [];
  for (const item of items.value) {
    if (item.creationOperationId) {
      newItems.push(item);
    } else {
      existing.push(item);
    }
  }
  return [...newItems, ...existing];
});

function requestKind(item: StoryIngestionItem, kind: 'phase' | 'memory') {
  if (item.kind === kind) return;
  if (item.kind === 'phase' && (item.endDate || item.phaseEndState)) {
    pendingKindChange.value = { id: item.id, kind };
    return;
  }
  applyKind(item, kind);
}

function applyKind(item: StoryIngestionItem, kind: 'phase' | 'memory') {
  if (kind === 'phase') {
    item.startDate = item.eventDate; item.eventDate = null; item.phaseEndState = 'unknown';
  } else {
    item.eventDate = item.startDate; item.startDate = null; item.endDate = null; item.phaseEndState = null;
  }
  item.kind = kind;
  refreshIssues(item);
  pendingKindChange.value = null;
}

function refreshIssues(item: StoryIngestionItem) {
  const next = deriveItemSemanticIssues({
    item,
    allDraftItems: items.value,
    enabledCategoryIds: new Set(props.categories.filter((category) => category.enabled).map((category) => category.id)),
    currentDay: todayKey(),
    existingPhases: props.phases,
    existingEvents: props.events,
    phaseConflictIds: phaseConflictIds.value
  });
  if (JSON.stringify(next) === JSON.stringify(item.issues)) return false;
  item.issues = next;
  return true;
}

async function createDraft() {
  if (!await requireSavedBirthDate()) return;
  if (canReuseReview.value) {
    activeStep.value = 'review';
    return;
  }
  if (reviewedSource.value) {
    emit('replace-source', clonePlainData(items.value), sourceKind.value === 'life_setup_audio' ? recorder.take.value : null);
    return;
  }
  emit('process', sourceKind.value === 'life_setup_audio' ? recorder.take.value : null);
}

function goToShare() {
  if (props.processing || props.committing) return;
  activeStep.value = 'share';
}

function goToReview() {
  if (!canReuseReview.value || props.processing || props.committing) return;
  activeStep.value = 'review';
}

async function startRecording() {
  if (!await requireSavedBirthDate()) return;
  await recorder.start();
}

async function stopRecording() {
  await recorder.stop();
}

function updatePhaseEndState(item: StoryIngestionItem, value: unknown) {
  if (value !== 'ongoing' && value !== 'ended' && value !== 'unknown') return;
  item.phaseEndState = value;
  refreshIssues(item);
}

function updateDescription(item: StoryIngestionItem, value: unknown) {
  const description = String(value ?? '');
  item.description = description || null;
  refreshIssues(item);
}

async function closeRequested() {
  if (props.committing) return;
  if (exitChoiceOpen.value || discardConfirmOpen.value || pendingKindChange.value) return;
  if (Date.now() < suppressCloseUntil) return;
  if (recorder.status.value === 'recording' || recorder.status.value === 'paused') await recorder.stop();
  if (props.processing) { discardConfirmOpen.value = true; return; }
  if (activeStep.value === 'review' || reviewedSource.value) { exitChoiceOpen.value = true; return; }
  if (recorder.take.value) { exitChoiceOpen.value = true; return; }
  if (typedText.value.trim()) { exitChoiceOpen.value = true; return; }
  emit('save-later', null);
}

async function saveAndClose() {
  suppressCloseUntil = Date.now() + 1000;
  emit('save-later', reviewedSource.value ? clonePlainData(items.value) : null);
  exitChoiceOpen.value = false;
}

async function discardRequested() {
  suppressCloseUntil = Date.now() + 1000;
  await recorder.cancel();
  emit('discard');
}

defineExpose({ requestClose: closeRequested, discardRecording: recorder.discardTake });

watch([() => props.draft.id, () => props.draft.state], ([draftId, state], [previousDraftId, previousState]) => {
  if (state === 'review') {
    if (draftId !== previousDraftId || previousState !== 'review' || !reviewedSource.value) reviewedSource.value = captureSource();
    activeStep.value = 'review';
  } else if (state === 'capturing' && previousState !== 'review') {
    if (draftId !== previousDraftId) reviewedSource.value = null;
    activeStep.value = 'share';
  }
}, { immediate: true });
watch(sourceKind, async (kind) => {
  if (kind !== 'life_setup_audio' && (recorder.status.value === 'recording' || recorder.status.value === 'paused')) {
    await recorder.stop();
  }
});
</script>

<template>
  <div
    class="flex h-full min-h-0 flex-col ph-no-capture"
    :class="props.mobile ? 'bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-text)]' : 'bg-[color:var(--app-modal-shell-bg)] text-default'"
    data-private="life-setup"
  >
    <div class="relative shrink-0 overflow-hidden">
      <header v-if="!props.mobile" class="relative flex h-16 items-center justify-center border-b border-default bg-default px-5">
        <h2 class="truncate text-center font-display text-lg font-semibold text-highlighted sm:text-xl">Story View Setup</h2>
        <div class="absolute right-5 top-1/2 -translate-y-1/2">
          <UButton
            class="shrink-0 rounded-full"
            color="neutral"
            variant="soft"
            size="sm"
            square
            icon="i-lucide-x"
            aria-label="Close Story View Setup"
            :disabled="props.committing"
            @click="closeRequested"
          />
        </div>
      </header>

      <nav
        aria-label="Setup steps"
        class="border-b py-2.5"
        :class="props.mobile
          ? 'border-[color:var(--mobile-ledger-divider)] bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)]'
          : 'border-default bg-elevated/50 px-5'"
      >
        <ol class="mx-auto flex w-fit max-w-full items-center justify-center gap-2">
          <li>
            <button
              type="button"
              class="group flex items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              :class="[step === 'share' ? 'text-highlighted' : 'text-muted hover:text-default', props.mobile ? 'min-h-11' : 'min-h-9']"
              :aria-current="step === 'share' ? 'step' : undefined"
              @click="goToShare"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold transition-colors"
                :class="step === 'share'
                  ? 'border-primary bg-primary text-inverted ring-4 ring-primary/10'
                  : 'border-primary/60 bg-primary/15 text-primary'"
              >
                <UIcon v-if="step === 'review'" name="i-lucide-check" class="size-3" />
                <span v-else>1</span>
              </span>
              <span>Share</span>
            </button>
          </li>
          <li aria-hidden="true" class="h-px w-8 shrink-0 sm:w-12" :class="step === 'review' ? 'bg-primary/60' : props.mobile ? 'bg-[color:var(--mobile-ledger-divider)]' : 'bg-default'" />
          <li>
            <button
              type="button"
              class="group flex items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-default"
              :class="[step === 'review' ? 'text-highlighted' : canReuseReview ? 'text-muted hover:text-default' : 'text-muted opacity-60', props.mobile ? 'min-h-11' : 'min-h-9']"
              :disabled="!canReuseReview"
              :aria-current="step === 'review' ? 'step' : undefined"
              @click="goToReview"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-[11px] font-bold transition-colors"
                :class="step === 'review'
                  ? 'border-primary bg-primary text-inverted ring-4 ring-primary/10'
                  : props.mobile
                    ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-muted)]'
                    : 'border-default bg-default text-muted'"
              >2</span>
              <span>Review</span>
            </button>
          </li>
        </ol>
      </nav>
    </div>

    <main
      class="min-h-0 flex-1 overflow-y-auto overscroll-contain"
      :class="props.mobile ? 'px-[var(--mobile-page-x)] py-4' : 'px-5 py-6'"
    >
      <div v-if="props.processing || props.draft.state === 'processing'" class="flex min-h-72 flex-col items-center justify-center gap-4 text-center" aria-live="polite">
        <UIcon v-if="!props.statusCheckAvailable" name="i-lucide-circle-dashed" class="size-7 animate-spin text-primary" />
        <UIcon v-else name="i-lucide-cloud-off" class="size-7 text-muted" />
        <div>
          <h3 class="font-display text-xl font-semibold text-highlighted">{{ props.statusCheckAvailable ? 'Processing status unavailable' : sourceKind === 'life_setup_audio' ? 'Processing recording…' : 'Preparing your draft…' }}</h3>
          <p v-if="sourceKind === 'life_setup_audio' && !props.statusCheckAvailable" class="mt-1 text-sm text-muted">Analyzing key moments and timeframes…</p>
        </div>
        <AppButton v-if="props.statusCheckAvailable" tone="secondary" @click="emit('check-status')">Check status</AppButton>
      </div>

      <div v-else-if="step === 'share'" class="mx-auto flex w-full max-w-xl flex-col gap-0">
        <div class="space-y-2 pb-5">
          <label class="block text-sm font-semibold text-highlighted">Birth date <span class="text-error" aria-hidden="true">*</span><span class="sr-only">(Required)</span></label>
          <div :class="props.mobile ? 'w-full' : 'w-56 max-w-full'">
            <DatePopoverPicker
              v-model="birthDateDraft"
              min="1900-01-01"
              :max="todayKey()"
              :invalid="birthDateInvalid"
              input-class="w-full"
              aria-label="Select your birth date"
              :disabled="birthDateSaving || recorder.status.value === 'recording' || recorder.status.value === 'paused'"
              @update:model-value="birthDateTouched = true; birthDateError = null; saveBirthDateIfChanged()"
            />
          </div>
          <p v-if="birthDateError" class="text-xs text-error" aria-live="polite">{{ birthDateError }}</p>
        </div>

        <div class="h-px w-full" :class="props.mobile ? 'bg-[color:var(--mobile-ledger-divider)]' : 'bg-default'" />

        <div class="space-y-3 pt-5">
          <div class="space-y-1.5">
            <label class="block text-sm font-semibold text-highlighted">Share your story</label>
            <p class="text-sm leading-relaxed text-muted">Mention key places you've lived, education, career milestones, trips, or meaningful relationships. Approximate years or timeframes work fine.</p>
          </div>

          <div v-if="!props.mobile" class="mx-auto flex h-10 w-max items-center gap-1 rounded-lg bg-elevated p-1 ring-1 ring-default" role="radiogroup" aria-label="How to share">
            <button
              type="button"
              class="inline-flex h-full items-center rounded-md px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_audio' ? 'bg-primary text-inverted shadow-xs' : 'bg-transparent text-muted hover:text-default'"
              role="radio"
              :aria-checked="sourceKind === 'life_setup_audio'"
              @click="sourceKind = 'life_setup_audio'"
            >
              Record
            </button>
            <button
              type="button"
              class="inline-flex h-full items-center rounded-md px-4 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_text' ? 'bg-primary text-inverted shadow-xs' : 'bg-transparent text-muted hover:text-default'"
              role="radio"
              :aria-checked="sourceKind === 'life_setup_text'"
              @click="sourceKind = 'life_setup_text'"
            >
              Write
            </button>
          </div>

          <MobileSegmentedControl v-if="props.mobile" v-model="sourceKind" :items="[{ label: 'Record', value: 'life_setup_audio' }, { label: 'Write', value: 'life_setup_text' }]" aria-label="How to share" block compact />

          <div v-if="sourceKind === 'life_setup_text'" class="space-y-1.5">
            <UTextarea
              v-model="typedText"
              :maxlength="STORY_INGESTION_TEXT_MAX_LENGTH"
              :rows="6"
              autoresize
              class="w-full ph-no-capture"
              placeholder="Rough notes or bullet points work fine — doesn't need to be exact or neat…"
              aria-label="Memories and periods from your life"
              :ui="{ base: props.mobile
                ? 'rounded-md border border-[color:var(--mobile-ledger-border)] !ring-0 bg-[color:var(--mobile-ledger-field)] px-3.5 py-3 text-sm leading-6 shadow-none text-[color:var(--mobile-ledger-heading)] placeholder:text-[color:var(--mobile-ledger-placeholder)] outline-none focus:border-primary focus:outline-none focus:ring-0 focus-visible:!ring-0'
                : 'rounded-md border border-default bg-default px-3.5 py-3 text-sm leading-6 shadow-none placeholder:text-muted focus:border-primary focus:ring-1 focus:ring-primary/25' }"
            />
            <p v-if="nearTextLimit" class="text-right text-xs text-muted">{{ typedText.length.toLocaleString() }} / {{ STORY_INGESTION_TEXT_MAX_LENGTH.toLocaleString() }}</p>
          </div>
          <div
            v-else
            class="relative rounded-md border p-5 text-center sm:p-6"
            :class="props.mobile
              ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]'
              : 'border-default bg-elevated/60'"
          >
            <div class="absolute right-3.5 top-3 text-right text-xs leading-tight text-muted">
              <span class="font-normal tabular-nums text-muted">10:00</span>
              <span class="block text-xs text-muted">Limit</span>
            </div>
            <p class="font-display text-3xl font-bold tabular-nums text-highlighted">{{ Math.floor(recorder.elapsedMs.value / 60000) }}:{{ String(Math.floor((recorder.elapsedMs.value % 60000) / 1000)).padStart(2, '0') }}</p>
            <div class="mt-4 flex flex-wrap justify-center gap-2">
              <AppButton v-if="recorder.status.value === 'idle'" tone="primary" :disabled="!birthDateValid || birthDateSaving" @click="startRecording">
                <UIcon name="i-lucide-mic" class="size-4" />
                <span>Record</span>
              </AppButton>
              <AppButton v-if="recorder.status.value === 'recording' || recorder.status.value === 'paused'" tone="secondary" class="!text-error" @click="stopRecording">
                <UIcon name="i-lucide-square" class="size-4" />
                <span>Stop</span>
              </AppButton>
              <AppButton v-if="recorder.status.value === 'recording' && recorder.pauseSupported.value" tone="secondary" @click="recorder.pause">
                Pause
              </AppButton>
              <AppButton v-if="recorder.status.value === 'paused'" tone="secondary" @click="recorder.resume">
                Resume
              </AppButton>
              <AppButton v-if="recorder.take.value" tone="secondary" :disabled="!birthDateValid || birthDateSaving" @click="startRecording">
                Record again
              </AppButton>
            </div>
            <audio v-if="recorder.take.value" class="mt-4 w-full" :src="recorder.take.value.playbackUrl" controls preload="metadata" />
            <p v-if="recorder.error.value" class="mt-3 text-sm text-error" aria-live="polite">{{ recorder.error.value }}</p>
          </div>
        </div>
      </div>

      <div v-else class="mx-auto w-full max-w-2xl space-y-4">
        <div class="border-b pb-4" :class="props.mobile ? 'border-[color:var(--mobile-ledger-divider)]' : 'border-default'">
          <div class="min-w-0 max-w-xl">
            <h3 class="font-display font-semibold text-highlighted" :class="props.mobile ? 'text-lg' : 'text-xl'">Choose what belongs in My Story</h3>
            <p class="mt-1 text-sm leading-6 text-muted">Review the suggested memories and phases. Edit anything that needs context, then add only the items you want.</p>
          </div>
        </div>

        <UAlert v-if="props.draft.issues.length" color="warning" variant="soft" :description="props.draft.issues.map((issue) => issueLabels[issue]).join(' ')" />
        <UAlert v-if="props.conflict" color="warning" variant="soft" title="This draft changed elsewhere" description="Your local edits are preserved. Reload the latest draft before continuing.">
          <template #actions><UButton size="xs" color="warning" variant="outline" @click="emit('reload')">Reload latest</UButton></template>
        </UAlert>

        <div
          class="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-md px-3.5 py-2.5 text-xs"
          :class="props.mobile
            ? 'border border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]'
            : 'bg-elevated/70 ring-1 ring-default'"
        >
          <div class="flex items-center gap-2.5">
            <button
              type="button"
              role="checkbox"
              :aria-checked="allSelected ? true : selectedCount > 0 ? 'mixed' : false"
              :aria-label="allSelected ? 'Deselect all' : 'Select all'"
              class="relative flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-all after:absolute after:-inset-3 after:content-[''] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
              :class="allSelected
                ? 'border-primary bg-primary text-inverted shadow-xs'
                : selectedCount > 0
                  ? 'border-primary bg-primary/20 text-primary shadow-xs'
                  : props.mobile
                    ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] text-transparent'
                    : 'border-default/80 bg-default/40 text-transparent hover:border-default'"
              @click="toggleSelectAll"
            >
              <UIcon v-if="allSelected" name="i-lucide-check" class="size-3.5 stroke-[2.5]" />
              <UIcon v-else-if="selectedCount > 0" name="i-lucide-minus" class="size-3.5 stroke-[2.5]" />
              <span v-else class="size-3.5" />
            </button>
            <span class="font-semibold text-highlighted">{{ selectedCount }}/{{ items.length }} selected</span>
          </div>
          <div class="flex items-center tabular-nums" aria-live="polite">
            <span
              v-if="quotaReady"
              class="font-semibold"
              :class="projectedStoryUsage > Number(props.storyLimit) ? 'text-error' : 'text-highlighted'"
            >
              {{ projectedStoryUsage }}/{{ Number(props.storyLimit) }} used
            </span>
            <span v-else class="text-muted">Checking allowance…</span>
          </div>
        </div>

        <UAlert
          v-if="quotaBlocksCommit"
          color="warning"
          variant="soft"
          title="Reduce your selection or upgrade"
          :description="`${quotaOverage} ${quotaOverage === 1 ? 'selected item exceeds' : 'selected items exceed'} your remaining Story allowance. Your full review stays here while you decide.`"
        >
          <template #actions><UButton size="xs" color="warning" variant="outline" @click="emit('upgrade')">View Pro</UButton></template>
        </UAlert>
        <UAlert
          v-else-if="remainingCapacity === 0"
          color="neutral"
          variant="soft"
          title="Your Story allowance is full"
          description="You can keep reviewing or editing this draft, remove Story items elsewhere, or view Pro before choosing what to add."
        >
          <template #actions><UButton size="xs" color="neutral" variant="outline" @click="emit('upgrade')">View Pro</UButton></template>
        </UAlert>

        <div class="flex flex-wrap items-center justify-center gap-2.5">
          <UTooltip text="A dated event in your life, e.g. Graduation day." :content="{ side: 'top' }" :class="props.mobile ? 'min-w-0 flex-1' : ''">
            <UButton
              color="neutral"
              variant="soft"
              icon="i-lucide-plus"
              label="Add memory"
              class="justify-center rounded-md bg-[color:var(--story-action-memory-bg)] px-3 py-1.5 text-xs font-medium text-[color:var(--story-action-memory-text)] hover:bg-[color:var(--story-action-memory-bg-hover)]"
              :class="props.mobile ? 'min-h-11 w-full' : ''"
              :disabled="items.length >= 40 || !!props.addingKind || props.committing || props.conflict"
              :loading="props.addingKind === 'memory'"
              @click="emit('add-item', 'memory')"
            />
          </UTooltip>
          <UTooltip text="A chapter in your life, e.g. College years." :content="{ side: 'top' }" :class="props.mobile ? 'min-w-0 flex-1' : ''">
            <UButton
              color="neutral"
              variant="soft"
              icon="i-lucide-plus"
              label="Add phase"
              class="justify-center rounded-md bg-[color:var(--app-soft-primary-bg)] px-3 py-1.5 text-xs font-medium text-[color:var(--app-soft-primary-text)] hover:bg-[color:var(--app-soft-primary-hover-bg)]"
              :class="props.mobile ? 'min-h-11 w-full' : ''"
              :disabled="items.length >= 40 || !!props.addingKind || props.committing || props.conflict"
              :loading="props.addingKind === 'phase'"
              @click="emit('add-item', 'phase')"
            />
          </UTooltip>
        </div>

        <div class="space-y-3.5">
          <article
            v-for="item in sortedItems"
            :key="item.id"
            class="group relative rounded-md border transition-[border-color,background-color] duration-150"
            :class="[
              props.mobile
                ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] p-3.5 shadow-[var(--mobile-ledger-shadow)]'
                : 'border-default bg-elevated/45 p-4',
              editingId === item.id
                ? 'border-primary/50 ring-1 ring-primary/30'
                : ''
            ]"
            :aria-describedby="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id) ? `issues-${item.id}` : undefined"
          >
            <div class="grid grid-cols-[auto_minmax(0,1fr)]" :class="props.mobile ? 'gap-x-3' : 'gap-x-4'">
              <div class="flex items-start justify-center pt-0.5">
                <button
                  type="button"
                  role="checkbox"
                  :aria-checked="item.included"
                  :aria-label="`Include ${item.title || 'untitled item'}`"
                  class="relative flex size-5 shrink-0 cursor-pointer items-center justify-center rounded-full border transition-all after:absolute after:-inset-3 after:content-[''] focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/50"
                  :class="item.included
                    ? 'border-primary bg-primary text-inverted shadow-xs'
                    : props.mobile
                      ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] text-transparent'
                      : 'border-default/80 bg-default/40 text-transparent hover:border-default'"
                  @click.stop="item.included = !item.included"
                >
                  <UIcon name="i-lucide-check" class="size-3.5 stroke-[2.5]" />
                </button>
              </div>

              <div class="min-w-0">
                <h4 class="min-w-0 break-words font-semibold text-base leading-snug text-highlighted">
                  {{ item.title || 'Untitled proposal' }}
                </h4>

                <div
                  class="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted"
                >
                  <span class="inline-flex items-center gap-1">
                    <UIcon :name="item.kind === 'phase' ? 'i-lucide-split' : 'i-lucide-camera'" class="size-3 text-muted/80" />
                    <span>{{ item.kind === 'phase' ? 'Phase' : 'Memory' }}</span>
                  </span>
                  <time class="inline-flex items-center gap-1 tabular-nums">
                    <UIcon name="i-lucide-calendar-days" class="size-3 text-muted/80" />
                    <span>{{ itemDateLabel(item) }}</span>
                  </time>
                  <template v-if="itemCategory(item.categoryId)">
                    <span class="inline-flex items-center gap-1.5">
                      <span
                        v-if="itemCategory(item.categoryId)?.swatch"
                        class="size-1.5 rounded-full shrink-0"
                        :style="{ backgroundColor: `var(--story-phase-${itemCategory(item.categoryId)?.swatch}-500)` }"
                        aria-hidden="true"
                      />
                      <span>{{ itemCategory(item.categoryId)?.label }}</span>
                    </span>
                  </template>
                </div>
              </div>

              <div class="col-start-2 min-w-0">
                <p v-if="item.description && editingId !== item.id" class="mt-2 text-sm leading-relaxed text-muted">
                  {{ item.description }}
                </p>

                <div
                  v-if="item.sourceReference?.excerpt || (sourceKind === 'life_setup_audio' && item.sourceReference?.audioTimestampMs != null)"
                  class="mt-2 flex min-w-0 items-center gap-1.5 rounded-md px-2.5 py-1 text-xs text-muted ring-1"
                  :class="props.mobile
                    ? 'bg-[color:var(--mobile-ledger-field)] ring-[var(--mobile-ledger-border)]'
                    : 'bg-default/40 ring-default/40'"
                  :title="item.sourceReference?.excerpt"
                >
                  <UIcon v-if="sourceKind === 'life_setup_audio' && item.sourceReference?.audioTimestampMs != null" name="i-lucide-mic" class="size-3 shrink-0 text-primary" />
                  <UIcon v-else name="i-lucide-quote" class="size-3 shrink-0 text-muted/60" />
                  <span v-if="sourceKind === 'life_setup_audio' && item.sourceReference?.audioTimestampMs != null" class="shrink-0 font-medium tabular-nums text-highlighted">
                    {{ formatAudioTimestamp(item.sourceReference.audioTimestampMs) }}
                  </span>
                  <span v-if="sourceKind === 'life_setup_audio' && item.sourceReference?.audioTimestampMs != null && item.sourceReference?.excerpt" class="shrink-0 text-muted/40">·</span>
                  <span v-if="item.sourceReference?.excerpt" class="min-w-0 truncate italic text-muted">
                    “{{ item.sourceReference.excerpt }}”
                  </span>
                </div>

                <div
                  v-if="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id)"
                  :id="`issues-${item.id}`"
                  class="mt-2 flex items-center gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs text-amber-700 dark:text-amber-400"
                  :title="itemIssuesText(item)"
                >
                  <UIcon name="i-lucide-alert-triangle" class="size-3.5 shrink-0 text-amber-500" />
                  <p class="min-w-0 flex-1" :class="props.mobile ? 'whitespace-normal' : 'truncate'">
                    {{ itemIssuesText(item) }}
                  </p>
                </div>

                <div
                  v-if="editingId !== item.id"
                  class="mt-4 flex items-center justify-end gap-2.5"
                >
                  <UButton
                    variant="soft"
                    color="error"
                    size="xs"
                    icon="i-lucide-trash-2"
                    class="!py-2 px-2.5"
                    :class="props.mobile ? 'min-h-11' : ''"
                    aria-label="Delete proposal"
                    @click.stop="removeItem(item.id)"
                  >
                    Delete
                  </UButton>
                  <UButton
                    variant="soft"
                    color="neutral"
                    size="xs"
                    icon="i-lucide-square-pen"
                    class="!py-2 px-2.5"
                    :class="props.mobile ? 'min-h-11' : ''"
                    aria-label="Edit proposal"
                    @click="editingId = item.id"
                  >
                    Edit
                  </UButton>
                </div>
              </div>
            </div>

            <div
              v-if="editingId === item.id"
              class="mt-4 space-y-4 border-t pt-4"
              :class="props.mobile ? 'border-[color:var(--mobile-ledger-divider)]' : 'border-default'"
              @input="refreshIssues(item)"
              @change="refreshIssues(item)"
            >
              <div>
                <label class="mb-2 block text-sm font-semibold text-highlighted">Title</label>
                <UInput v-model="item.title" maxlength="120" class="w-full ph-no-capture" placeholder="Title" />
              </div>

              <div>
                <div class="mb-2 flex items-center gap-1.5">
                  <label class="block text-sm font-semibold text-highlighted">Kind</label>
                  <UTooltip text="Memory: A single dated moment. Phase: A period or chapter with a date range." :content="{ side: 'top' }">
                    <span class="inline-flex cursor-pointer text-muted hover:text-highlighted transition-colors" tabindex="0" role="img" aria-label="Kind details">
                      <UIcon name="i-lucide-info" class="size-3.5" />
                    </span>
                  </UTooltip>
                </div>
                <div class="inline-flex rounded-lg p-1 ring-1" :class="props.mobile ? 'bg-[color:var(--mobile-ledger-field)] ring-[var(--mobile-ledger-border)]' : 'bg-default/70 ring-default'">
                  <UTooltip text="A single moment, milestone, or event that happened on a date." :content="{ side: 'top' }">
                    <button
                      type="button"
                      class="flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      :class="item.kind === 'memory' ? 'bg-primary text-inverted shadow-xs' : 'text-muted hover:text-highlighted'"
                      @click="requestKind(item, 'memory')"
                    >
                      <UIcon name="i-lucide-camera" class="size-3.5" />
                      <span>Memory</span>
                    </button>
                  </UTooltip>
                  <UTooltip text="A continuous chapter, era, or period of life with a date range." :content="{ side: 'top' }">
                    <button
                      type="button"
                      class="flex min-h-8 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
                      :class="item.kind === 'phase' ? 'bg-primary text-inverted shadow-xs' : 'text-muted hover:text-highlighted'"
                      @click="requestKind(item, 'phase')"
                    >
                      <UIcon name="i-lucide-split" class="size-3.5" />
                      <span>Phase</span>
                    </button>
                  </UTooltip>
                </div>
              </div>

              <StorySetupDateField v-if="item.kind === 'memory'" v-model="item.eventDate" label="Date" />
              <template v-else>
                <StorySetupDateField v-model="item.startDate" label="Start date" />
                <div>
                  <label class="mb-2 block text-sm font-semibold text-highlighted">Phase end</label>
                  <USelect :model-value="item.phaseEndState ?? undefined" :items="[{ label: 'Ongoing', value: 'ongoing' }, { label: 'Ended', value: 'ended' }, { label: 'Not sure', value: 'unknown' }]" value-key="value" label-key="label" class="w-fit min-w-36" @update:model-value="updatePhaseEndState(item, $event)" />
                </div>
                <StorySetupDateField v-if="item.phaseEndState === 'ended'" v-model="item.endDate" label="End date" />
              </template>

              <div>
                <label class="mb-2 block text-sm font-semibold text-highlighted">Category</label>
                <div class="w-fit min-w-48 max-w-xs">
                  <StoryCategoryPicker v-model="item.categoryId" />
                </div>
              </div>

              <div>
                <label class="mb-2 block text-sm font-semibold text-highlighted">Description</label>
                <UTextarea :model-value="item.description ?? ''" maxlength="2000" :rows="3" autoresize class="w-full ph-no-capture" placeholder="Add additional details or memories..." @update:model-value="updateDescription(item, $event)" />
              </div>

              <div class="flex items-center justify-end gap-2.5 border-t pt-3.5" :class="props.mobile ? 'border-[color:var(--mobile-ledger-divider)]' : 'border-default'">
                <UButton
                  variant="soft"
                  color="neutral"
                  size="xs"
                  class="!py-2 px-2.5"
                  :class="props.mobile ? 'min-h-11' : ''"
                  aria-label="Cancel changes"
                  :disabled="!hasEditingChanges"
                  @click="cancelEditing(item)"
                >
                  Cancel
                </UButton>
                <UButton
                  variant="solid"
                  color="primary"
                  size="xs"
                  class="!py-2 px-2.5"
                  :class="props.mobile ? 'min-h-11' : ''"
                  aria-label="Done editing"
                  @click="editingId = null"
                >
                  Done
                </UButton>
              </div>
            </div>
          </article>
        </div>
      </div>

      <div
        v-if="props.error"
        class="mx-auto mt-4 flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-md border border-error/35 bg-error/10 px-3.5 py-2.5 text-sm text-error"
        role="alert"
        aria-live="assertive"
      >
        <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0" />
        <p class="min-w-0 flex-1">{{ props.error }}</p>
        <UButton v-if="props.statusCheckAvailable" size="xs" color="error" variant="outline" @click="emit('check-status')">Check status</UButton>
        <UButton v-else-if="step === 'share'" size="xs" color="error" variant="outline" :disabled="props.processing" @click="createDraft">Try again</UButton>
        <UButton v-else-if="props.commitRetryAvailable && !quotaBlocksCommit" size="xs" color="error" variant="outline" :disabled="!canCommit" @click="emit('commit', clonePlainData(items))">Retry confirmation</UButton>
        <UButton v-else-if="!props.conflict" size="xs" color="error" variant="outline" @click="emit('save-review', clonePlainData(items))">Retry save</UButton>
      </div>
    </main>

    <footer
      class="flex flex-col gap-2"
      :class="props.mobile
        ? 'mobile-surface-footer bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] pt-3 pb-[max(1.5rem,calc(var(--native-safe-area-bottom)+0.75rem))]'
        : 'border-t border-default bg-default px-5 py-4'"
    >
      <div class="flex w-full gap-2" :class="props.mobile ? 'flex-col items-stretch' : 'items-center justify-between'">
        <div class="flex min-w-0 items-center gap-2">
          <p v-if="step === 'review' && excludedCount" class="max-w-md text-xs text-muted">
            {{ excludedCount }} {{ excludedCount === 1 ? 'item is' : 'items are' }} excluded.
          </p>
        </div>
        <div class="flex items-center gap-2" :class="props.mobile ? 'w-full' : ''">
          <UButton variant="ghost" color="neutral" :class="props.mobile ? 'min-h-11 shrink-0 px-4' : ''" @click="closeRequested">Cancel</UButton>
          <AppButton
            v-if="step === 'share' && props.draft.state !== 'processing'"
            tone="primary"
            :disabled="!canContinueFromShare"
            :loading="props.processing || birthDateSaving"
            :class="props.mobile ? 'min-h-11 min-w-0 flex-1 justify-center' : ''"
            @click="createDraft"
          >
            <span>{{ shareActionLabel }}</span>
            <UIcon name="i-lucide-arrow-right" class="size-4" />
          </AppButton>
          <AppButton v-else-if="step !== 'share' && props.draft.state !== 'processing'" tone="primary" :disabled="!canCommit" :loading="props.committing" :class="props.mobile ? 'min-h-11 min-w-0 flex-1 justify-center' : ''" @click="emit('commit', clonePlainData(items))">{{ commitActionLabel }}</AppButton>
        </div>
      </div>
    </footer>

    <UModal v-model:open="exitChoiceOpen" title="Leave Life Setup?" :description="exitDescription" :ui="props.mobile ? mobileDialogUi : undefined">
      <template #footer><div class="w-full gap-2" :class="props.mobile ? 'grid grid-cols-2' : 'flex flex-wrap justify-end'"><AppButton tone="danger" :class="props.mobile ? 'min-h-11 justify-center' : ''" @click="exitChoiceOpen = false; discardConfirmOpen = true">Discard draft</AppButton><AppButton tone="primary" :class="props.mobile ? 'min-h-11 justify-center' : ''" @click="saveAndClose">Save for later</AppButton></div></template>
    </UModal>
    <MobileConfirmDialog v-model:open="discardConfirmOpen" title="Discard this draft?" description="Your proposals and saved text will be removed. Nothing already in My Story will be changed." confirm-label="Discard draft" :loading="false" @confirm="discardRequested" />
    <UModal :open="!!pendingKindChange" title="Change to a memory?" description="Phase-only end details will be removed." :ui="props.mobile ? mobileDialogUi : undefined">
      <template #footer><div class="w-full gap-2" :class="props.mobile ? 'grid grid-cols-2' : 'flex justify-end'"><AppButton tone="secondary" :class="props.mobile ? 'min-h-11 justify-center' : ''" @click="pendingKindChange = null">Keep phase</AppButton><AppButton v-if="pendingKindChange" tone="primary" :class="props.mobile ? 'min-h-11 justify-center' : ''" @click="applyKind(items.find((item) => item.id === pendingKindChange!.id)!, pendingKindChange.kind)">Change to memory</AppButton></div></template>
    </UModal>
  </div>
</template>
