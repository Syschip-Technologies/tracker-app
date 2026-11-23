<!--
  Invariants:
  One focused Share -> Review flow; proposals stay editable and selected before the single canonical commit. This flow saves the birth date (saveBirthDateIfChanged).
  Drafts arriving from the server are never echoed back as save-review (applyingServerDraft flag, sync watcher, cleared in a microtask). Share reuses the existing review unless the source changed; "Update review" emits replace-source with edited items rather than re-processing.
  Errors: one banner at the top of the step (above Birth date on Share), scrolled into view, never over the processing screen; processing offers only Cancel and go back (no status checks).
  Proposal pills: Kind, optional Category, Date last (respects precision, two-digit apostrophe year). Saved edits replace the local review item immediately.
  Web edits a proposal in a compact modal; mobile uses MobileStoryEditor in draft mode on a raised surface, whose native Back (with discard protection) runs before this flow's handler; never autosave an unfinished item on exit.
  Third-party AI disclosure (Apple 5.1.2(i)): iOS shows one caption under Create draft (showAiNotice); no provider naming in app UI and no separate permission step (owner, 2026-10-17).
  T0051: there is no Free plan; during the 7-day trial everything selected saves, and Review carries one quiet line offering Pro at the annual price (emits upgrade). The capacity choices below apply only if a trial limit is reached.
  T0049: Share asks for "a few moments that shaped you"; the Free limit is not shown before sharing (owner, 2026-10-22: it first appears in the Review offer). Over the remaining Free capacity, Review offers two equal choices, never a warning: choose up to N to save free (the normal selection) or save all with Pro at the annual price (emits upgrade). While a purchase confirms, the offer gives way to a pending note. First run (/app/welcome) labels Cancel "Skip for now", sets the title and is full page (fullPage: brand mark in the header, footer actions held to the content width); any close with nothing shared emits skip (the draft is removed), otherwise the normal leave choice applies.
-->
<script setup lang="ts">
import { appIcons } from '~/utils/appIcons';
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  STORY_INGESTION_BLOCKING_ISSUES,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  clonePlainData,
  storyIngestionYearHint,
  type StoryIngestionDraftV1,
  type StoryIngestionIssueCode,
  type StoryIngestionItem,
  type StoryIngestionSourceKind
} from '~~/lib/domain/storyIngestion';
import {
  formatStoryDateInputCompact,
  formatStoryDateRangeCompact,
  projectStoryDate,
  storyDateValueFromProjection,
  type StoryDatePrecision
} from '~~/lib/domain/storyDates';
import { useLifeSetupRecorder, type LifeSetupRecordingTake } from '~/composables/useLifeSetupRecorder';
import {
  applyLifeSetupReviewItemEdit,
  evaluateLifeSetupReviewItems,
  lifeSetupPhaseConflictIds,
  prospectiveLifeSetupInclusionIssues,
  reconcileLifeSetupReviewItems,
  type LifeSetupReviewValidationContext
} from '~/utils/lifeSetupReview';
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
  planDialogActive?: boolean;
  annualPrice?: string | null;
  purchasePending?: boolean;
  firstRun?: boolean;
  title?: string;
  fullPage?: boolean;
  mobile?: boolean;
}>();
const sourceKind = defineModel<StoryIngestionSourceKind>('sourceKind', { required: true });
const typedText = defineModel<string>('typedText', { required: true });
const recordingPlayback = ref<HTMLAudioElement | null>(null);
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
// A typo in the year (2026 for 1996) still passes the 1900-today range; flag implausible ages but do not block,
// because the date is still possible and the Terms, not this step, carry the age rule (owner, 2026-10-17).
const birthDateAgeHint = computed(() => {
  if (!birthDateValid.value) return null;
  const today = todayKey();
  const age = Number(today.slice(0, 4)) - Number(birthDateDraft.value.slice(0, 4)) - (today.slice(5) < birthDateDraft.value.slice(5) ? 1 : 0);
  if (age >= 5 && age <= 110) return null;
  return `Check the year: this date makes you ${age} ${age === 1 ? 'year' : 'years'} old.`;
});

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
  'save-later': [items: StoryIngestionItem[] | null, onComplete?: (closed: boolean) => void];
  process: [take: LifeSetupRecordingTake | null];
  'save-review': [items: StoryIngestionItem[]];
  commit: [items: StoryIngestionItem[]];
  discard: [];
  reload: [];
  'replace-source': [items: StoryIngestionItem[], take: LifeSetupRecordingTake | null];
  'add-item': [kind: 'memory' | 'phase'];
  'cancel-processing': [];
  upgrade: [selectedCount: number, items: StoryIngestionItem[]];
  skip: [];
}>();

const recorder = useLifeSetupRecorder();
const items = ref<StoryIngestionItem[]>(clonePlainData(props.draft.items));
let knownReviewItemIds = new Set(props.draft.items.map((item) => item.id));
const editingId = ref<string | null>(null);
const editingDraft = ref<StoryIngestionItem | null>(null);
const pendingNewItemId = ref<string | null>(null);
const automaticSelectionIssues = ref<Record<string, StoryIngestionIssueCode[]>>({});
const editingItem = computed(() => editingDraft.value);
const editingMemoryDraft = computed(() => {
  const item = editingItem.value;
  if (!item || item.kind !== 'memory') return null;
  return {
    title: item.title,
    eventDate: item.eventDate ? projectStoryDate(item.eventDate, 'event') : null,
    eventDatePrecision: item.eventDate?.precision,
    eventYearHint: storyIngestionYearHint(item, 'primary'),
    categoryId: item.categoryId,
    description: item.description
  };
});
const editingPhaseDraft = computed(() => {
  const item = editingItem.value;
  if (!item || item.kind !== 'phase') return null;
  return {
    title: item.title,
    startDate: item.startDate ? projectStoryDate(item.startDate, 'start') : null,
    startDatePrecision: item.startDate?.precision,
    endDate: item.phaseEndState === 'ended' && item.endDate ? projectStoryDate(item.endDate, 'end', todayKey()) : null,
    endDatePrecision: item.phaseEndState === 'ended' ? item.endDate?.precision ?? null : null,
    phaseEndState: item.phaseEndState ?? 'unknown',
    startYearHint: storyIngestionYearHint(item, 'primary'),
    endYearHint: storyIngestionYearHint(item, 'end'),
    categoryId: item.categoryId,
    description: item.description
  };
});
const exitChoiceOpen = ref(false);
const discardConfirmOpen = ref(false);
const saveLaterPending = ref(false);
const saveLaterError = ref(false);
let suppressCloseUntil = 0;

watch(() => props.planDialogActive, (active) => {
  if (active) exitChoiceOpen.value = false;
}, { flush: 'sync' });

watch([exitChoiceOpen, discardConfirmOpen], ([exitOpen, discardOpen], [prevExit, prevDiscard]) => {
  if ((!exitOpen && prevExit) || (!discardOpen && prevDiscard)) {
    suppressCloseUntil = Date.now() + 600;
  }
  if (!exitOpen && prevExit) saveLaterError.value = false;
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
  && !props.conflict
  && !birthDateSaving.value
  && (canReuseReview.value || sourceReady.value));
// Apple 5.1.2(i) asks for in-app disclosure before data goes to third-party AI; web and Android have no such rule, so
// only iOS shows it (owner, 2026-10-17).
const showAiNotice = getCapacitorNativePlatform() === 'ios'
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
    if (replaceAll) {
      knownReviewItemIds = new Set();
      pendingNewItemId.value = null;
      editingId.value = null;
      editingDraft.value = null;
      automaticSelectionIssues.value = {};
    }
    for (const item of props.draft.items) knownReviewItemIds.add(item.id);
    if (editingId.value && !items.value.some((item) => item.id === editingId.value)) editingId.value = null;
    if (reconciled.newItemId) {
      const newItem = items.value.find((item) => item.id === reconciled.newItemId);
      pendingNewItemId.value = newItem?.creationOperationId ? newItem.id : null;
      editingId.value = reconciled.newItemId;
    }
  }
  queueMicrotask(() => { applyingServerDraft = false; });
}, { flush: 'sync' });
watch(items, (next) => {
  if (applyingServerDraft || props.draft.state !== 'review') return;
  const evaluated = evaluateLifeSetupReviewItems(next, reviewValidationContext());
  const issuesChanged = evaluated.some((item, index) => (
    JSON.stringify(item.issues) !== JSON.stringify(next[index]?.issues)
  ));
  if (issuesChanged) {
    items.value = evaluated;
    return;
  }
  refreshAutomaticSelectionIssues(next);
  emit('save-review', clonePlainData(next));
}, { deep: true });

const step = computed(() => activeStep.value);
const processingShown = computed(() => props.processing || props.draft.state === 'processing');
// The error leads the step but the user may be scrolled to the recorder or the list: bring it into view when it appears.
const errorBanner = ref<HTMLElement | null>(null);
watch(() => props.error && !processingShown.value ? props.error : null, async (message) => {
  if (!message) return;
  await nextTick();
  errorBanner.value?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
});
const selectedCount = computed(() => items.value.filter((item) => item.included).length);
const commitActionLabel = computed(() => {
  const count = selectedCount.value;
  const itemLabel = `${count} ${count === 1 ? 'item' : 'items'}`;
  return props.mobile ? `Add ${itemLabel}` : `Add ${itemLabel} to My Story`;
});
const quota = computed(() => evaluateStorySetupQuota(selectedCount.value, props.storyUsage, props.storyLimit));
const remainingCapacity = computed(() => quota.value.remaining);
const quotaOverage = computed(() => quota.value.overage);
const quotaBlocksCommit = computed(() => quota.value.blocksCommit);
// The capacity offer appears only when some trial capacity is left; a full Story keeps the limit-reached note.
const quotaOfferVisible = computed(() => quotaBlocksCommit.value && (remainingCapacity.value ?? 0) > 0 && !props.purchasePending);
const choosingFree = ref(false);
// T0051: the day-0 Pro offer during the free trial, when nothing blocks saving.
const access = useAccessState();
const trialOfferVisible = computed(() => access.inTrial.value && !quotaBlocksCommit.value && !props.purchasePending && selectedCount.value > 0);
const keepWithProLabel = computed(() => props.annualPrice ? `Keep it with Pro · ${props.annualPrice}/year` : 'Keep it with Pro');
watch(quotaBlocksCommit, (blocks) => { if (!blocks) choosingFree.value = false; });
const saveAllLabel = computed(() => props.annualPrice ? `Save all with Pro · ${props.annualPrice}/year` : 'Save all with Pro');
const phaseConflictIds = computed(() => lifeSetupPhaseConflictIds(items.value, props.phases, todayKey()));
const selectedHaveIssues = computed(() => items.value.some((item) => item.included && (
  item.issues.some((issue) => STORY_INGESTION_BLOCKING_ISSUES.has(issue)) || phaseConflictIds.value.has(item.canonicalId)
)));
const canCommit = computed(() => selectedCount.value > 0 && !selectedHaveIssues.value && !quotaBlocksCommit.value
  && !props.processing && !props.committing && !props.addingKind && !props.conflict
  && (!props.error || props.commitRetryAvailable));
const nearTextLimit = computed(() => typedText.value.length >= STORY_INGESTION_TEXT_MAX_LENGTH - 1000);
const expiryLabel = computed(() => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(new Date(props.draft.expiresAt)));
const exitDescription = computed(() => {
  if (props.conflict) return 'This draft changed elsewhere. Leaving keeps the latest saved version, but unsaved edits on this device will be lost.';
  if (saveLaterError.value) return props.error ?? 'Could not save this draft. Check your connection and try again.';
  return recorder.take.value
    ? `Your draft stays available until ${expiryLabel.value}, but this recording is only on this device and will be removed when you leave.`
    : `You can return to this draft until ${expiryLabel.value}.`;
});
const lifeSetupDecisionDialogUi = computed(() => (props.mobile
  ? {
      overlay: 'z-[150]',
      content: 'z-[151] w-[min(calc(100vw-2rem),22rem)] max-w-none rounded-card',
      header: 'p-4 pb-2',
      body: 'px-4 py-2 text-sm leading-relaxed',
      footer: 'p-4 pt-3'
    }
  : { overlay: 'z-[150]', content: 'z-[151] w-[calc(100vw-2rem)] max-w-sm' }));
const discardConfirmTitle = 'Discard this draft?';
const discardConfirmDescription = 'Your proposals and saved text will be removed. Nothing already in My Story will be changed.';
const editorModalContentOptions = { onOpenAutoFocus: (event: Event) => event.preventDefault() };
const editorModalUi = {
  overlay: 'z-[80]',
  header: 'sr-only',
  content: 'z-[81] w-[calc(100vw-1.5rem)] max-w-[calc(100vw-1.5rem)] !top-[11dvh] !-translate-y-0 !p-0 !overflow-visible !rounded-none border-0 bg-transparent shadow-none ring-0 sm:w-[min(27rem,calc(100vw-1.5rem))] sm:max-w-none',
  body: '!overflow-visible !p-0'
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

// Names the boundary still missing and any year the narration gave for it (K34); a month is still required.
function unknownDateLabel(item: StoryIngestionItem): string {
  const primaryYear = storyIngestionYearHint(item, 'primary');
  if (item.kind === 'memory') return primaryYear ? `Add the month in ${primaryYear}, or exclude this item.` : issueLabels.unknown_date;
  const endYear = storyIngestionYearHint(item, 'end');
  const missing = [
    !item.startDate && (primaryYear ? `the start month in ${primaryYear}` : 'the start date'),
    item.phaseEndState === 'ended' && !item.endDate && (endYear ? `the end month in ${endYear}` : 'the end date')
  ].filter(Boolean);
  return missing.length ? `Add ${missing.join(' and ')}, or exclude this item.` : issueLabels.unknown_date;
}

function itemDateLabel(item: StoryIngestionItem): string | null {
  if (item.kind === 'memory') return item.eventDate ? formatStoryDateInputCompact(item.eventDate) : null;
  if (!item.startDate) return null;
  if (item.phaseEndState === 'ongoing') return `${formatStoryDateInputCompact(item.startDate)}–Present`;
  if (item.phaseEndState !== 'ended' || !item.endDate) return null;
  return formatStoryDateRangeCompact(item.startDate, item.endDate);
}

const itemCategory = (id?: string | null) => props.categories.find((c) => c.id === id);
const allSelected = computed(() => items.value.length > 0 && items.value.every((item) => item.included));
function toggleSelectAll() {
  const target = !allSelected.value;
  for (const item of items.value) {
    item.included = target;
  }
}

function itemIssuesText(item: StoryIngestionItem): string {
  const issueCodes = [...new Set([
    ...item.issues,
    ...(automaticSelectionIssues.value[item.id] ?? [])
  ])];
  const issues = issueCodes.map((issue) => issue === 'unknown_date' ? unknownDateLabel(item) : issueLabels[issue]);
  if (phaseConflictIds.value.has(item.canonicalId) || props.problemItemIds?.includes(item.id)) {
    issues.push('This conflicts with selected or existing Story items.');
  }
  return issues.join(' ');
}

function itemHasIssues(item: StoryIngestionItem) {
  return item.issues.length > 0
    || (automaticSelectionIssues.value[item.id]?.length ?? 0) > 0
    || phaseConflictIds.value.has(item.canonicalId)
    || !!props.problemItemIds?.includes(item.id);
}

function removeItem(id: string) {
  const index = items.value.findIndex((item) => item.id === id);
  if (index !== -1) {
    if (editingId.value === id) {
      editingId.value = null;
    }
    const { [id]: _removed, ...remainingAutomaticIssues } = automaticSelectionIssues.value;
    automaticSelectionIssues.value = remainingAutomaticIssues;
    items.value.splice(index, 1);
  }
}

watch(editingId, (newId) => {
  const target = newId ? items.value.find((item) => item.id === newId) : null;
  editingDraft.value = target ? clonePlainData(target) : null;
}, { immediate: true });

function cancelEditing() {
  const discardNewItemId = pendingNewItemId.value === editingId.value ? pendingNewItemId.value : null;
  editingDraft.value = null;
  editingId.value = null;
  pendingNewItemId.value = null;
  if (discardNewItemId) removeItem(discardNewItemId);
}

function cancelCurrentEditing() {
  if (editingItem.value) cancelEditing();
}

function finishEditing() {
  editingDraft.value = null;
  editingId.value = null;
  pendingNewItemId.value = null;
}

function commitEditing() {
  const draft = editingItem.value;
  if (!draft || !items.value.some((item) => item.id === editingId.value)) return;
  const result = applyLifeSetupReviewItemEdit({
    items: items.value,
    editedItem: draft,
    context: reviewValidationContext()
  });
  items.value = result.items;
  const nextAutomaticIssues = { ...automaticSelectionIssues.value };
  if (result.automaticSelectionIssues.length) {
    nextAutomaticIssues[draft.id] = result.automaticSelectionIssues;
    automaticSelectionIssues.value = nextAutomaticIssues;
  } else {
    const { [draft.id]: _removedIssues, ...remainingIssues } = nextAutomaticIssues;
    automaticSelectionIssues.value = remainingIssues;
  }
  finishEditing();
}

function saveMobileDraft(item: StoryIngestionItem) {
  if (item.id !== editingId.value) return;
  editingDraft.value = item;
  commitEditing();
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

function reviewValidationContext(): LifeSetupReviewValidationContext {
  return {
    categories: props.categories,
    phases: props.phases,
    events: props.events,
    currentDay: todayKey()
  };
}

function refreshAutomaticSelectionIssues(source: StoryIngestionItem[]) {
  const next: Record<string, StoryIngestionIssueCode[]> = {};
  for (const id of Object.keys(automaticSelectionIssues.value)) {
    const issues = prospectiveLifeSetupInclusionIssues({
      items: source,
      itemId: id,
      context: reviewValidationContext()
    });
    if (issues.length) next[id] = issues;
  }
  automaticSelectionIssues.value = next;
}

async function createDraft() {
  if (!await requireSavedBirthDate()) return;
  if (canReuseReview.value) {
    activeStep.value = 'review';
    return;
  }
  if (props.processing || props.conflict) return;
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

type MemoryDraftSavePayload = { draft?: {
  title: string;
  eventDate: string | null;
  eventDatePrecision: StoryDatePrecision | null;
  categoryId: string | null;
  description: string | null;
} };
type PhaseDraftSavePayload = { draft?: {
  title: string;
  startDate: string | null;
  startDatePrecision: StoryDatePrecision | null;
  endDate: string | null;
  endDatePrecision: StoryDatePrecision | null;
  phaseEndState: 'ongoing' | 'ended' | 'unknown';
  categoryId: string | null;
  description: string | null;
} };

type MemoryDraft = NonNullable<MemoryDraftSavePayload['draft']>;
type PhaseDraft = NonNullable<PhaseDraftSavePayload['draft']>;

function applyMemoryFields(item: StoryIngestionItem, draft: MemoryDraft) {
  item.title = draft.title;
  item.eventDate = draft.eventDate && draft.eventDatePrecision
    ? { value: storyDateValueFromProjection(draft.eventDate, draft.eventDatePrecision), precision: draft.eventDatePrecision }
    : null;
  item.categoryId = draft.categoryId;
  item.description = draft.description;
}

function applyPhaseFields(item: StoryIngestionItem, draft: PhaseDraft) {
  item.title = draft.title;
  item.startDate = draft.startDate && draft.startDatePrecision
    ? { value: storyDateValueFromProjection(draft.startDate, draft.startDatePrecision), precision: draft.startDatePrecision }
    : null;
  item.phaseEndState = draft.phaseEndState;
  item.endDate = draft.phaseEndState === 'ended' && draft.endDate && draft.endDatePrecision
    ? {
        value: storyDateValueFromProjection(draft.endDate, draft.endDatePrecision),
        precision: draft.endDatePrecision
      }
    : null;
  item.categoryId = draft.categoryId;
  item.description = draft.description;
}

function switchToPhase(_kind: 'phase', draft: MemoryDraft) {
  const item = editingItem.value;
  if (!item || item.kind !== 'memory') return;
  applyMemoryFields(item, draft);
  item.startDate = item.eventDate;
  item.phaseEndState ??= 'unknown';
  item.kind = 'phase';
}

function switchToMemory(_kind: 'memory', draft: PhaseDraft) {
  const item = editingItem.value;
  if (!item || item.kind !== 'phase') return;
  applyPhaseFields(item, draft);
  item.eventDate = item.startDate;
  item.kind = 'memory';
}

function saveMemoryDraft(payload: MemoryDraftSavePayload) {
  const item = editingItem.value;
  if (!item || item.kind !== 'memory' || !payload.draft) return;
  applyMemoryFields(item, payload.draft);
  item.startDate = null;
  item.endDate = null;
  item.phaseEndState = null;
  commitEditing();
}

function savePhaseDraft(payload: PhaseDraftSavePayload) {
  const item = editingItem.value;
  if (!item || item.kind !== 'phase' || !payload.draft) return;
  applyPhaseFields(item, payload.draft);
  item.eventDate = null;
  commitEditing();
}

function handleEditingModalOpen(kind: 'memory' | 'phase', value: boolean) {
  if (!value && editingItem.value?.kind === kind) cancelCurrentEditing();
}

async function closeRequested() {
  if (props.committing || props.planDialogActive) return;
  if (exitChoiceOpen.value || discardConfirmOpen.value) return;
  if (Date.now() < suppressCloseUntil) return;
  if (recorder.status.value === 'recording' || recorder.status.value === 'paused') await recorder.stop();
  if (props.planDialogActive) return;
  if (props.processing) { discardConfirmOpen.value = true; return; }
  if (activeStep.value === 'review' || reviewedSource.value) { exitChoiceOpen.value = true; return; }
  if (recorder.take.value) { exitChoiceOpen.value = true; return; }
  if (typedText.value.trim()) { exitChoiceOpen.value = true; return; }
  // First run (Skip, close or Back): nothing was shared, so the untouched draft is removed rather than kept.
  if (props.firstRun) { emit('skip'); return; }
  emit('save-later', null);
}

async function mobileBackRequested() {
  if (editingItem.value) {
    cancelCurrentEditing();
    return;
  }
  await closeRequested();
}

function saveAndClose() {
  if (saveLaterPending.value) return;
  suppressCloseUntil = Date.now() + 1000;
  if (props.conflict) {
    exitChoiceOpen.value = false;
    emit('close');
    return;
  }
  saveLaterError.value = false;
  saveLaterPending.value = true;
  emit('save-later', reviewedSource.value ? clonePlainData(items.value) : null, (closed) => {
    saveLaterPending.value = false;
    if (!closed) saveLaterError.value = true;
  });
}

async function discardRequested() {
  suppressCloseUntil = Date.now() + 1000;
  await recorder.cancel();
  emit('discard');
}

defineExpose({ requestClose: closeRequested, requestBack: mobileBackRequested, discardRecording: recorder.discardTake });

watch([() => props.draft.id, () => props.draft.state, () => props.conflict], ([draftId, state, conflict], [previousDraftId, previousState, previousConflict]) => {
  const reloaded = previousConflict && !conflict;
  if (state === 'review') {
    if (reloaded) {
      // A retained local recording is not the source of another device's review.
      reviewedSource.value = { ...captureSource(), recording: null };
    } else if (draftId !== previousDraftId || previousState !== 'review' || !reviewedSource.value) reviewedSource.value = captureSource();
    activeStep.value = 'review';
  } else if ((state === 'capturing' && previousState !== 'review') || reloaded) {
    if (draftId !== previousDraftId || reloaded) reviewedSource.value = null;
    activeStep.value = 'share';
  }
}, { immediate: true });
watch(sourceKind, async (kind) => {
  if (kind !== 'life_setup_audio') recordingPlayback.value?.pause();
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
    <div v-if="!props.mobile" class="relative shrink-0 overflow-hidden">
      <header class="relative flex h-16 items-center justify-center border-b border-default/70 bg-default/95 px-5">
        <div v-if="props.fullPage" class="absolute left-5 top-1/2 -translate-y-1/2">
          <Logo cut="small" class="h-7" />
        </div>
        <h2 class="truncate text-center text-lg font-semibold text-highlighted sm:text-xl">{{ props.title ?? 'Story view setup' }}</h2>
        <div class="absolute right-5 top-1/2 -translate-y-1/2">
          <UButton
            class="web-close-x shrink-0"
            color="error"
            variant="ghost"
            square
            icon="i-lucide-x"
            aria-label="Close story view setup"
            :disabled="props.committing"
            @click="closeRequested"
          />
        </div>
      </header>

      <nav
        aria-label="Setup steps"
        class="border-b border-default bg-elevated/50 px-5 py-2.5"
      >
        <ol class="mx-auto flex w-fit max-w-full items-center justify-center gap-2">
          <li>
            <button
              type="button"
              class="group flex min-h-9 items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              :class="step === 'share' ? 'text-highlighted' : 'text-muted hover:text-default'"
              :aria-current="step === 'share' ? 'step' : undefined"
              @click="goToShare"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-caption font-bold transition-colors"
                :class="step === 'review'
                  ? 'border-primary bg-primary text-inverted shadow-xs'
                  : 'border-primary bg-transparent text-primary'"
              >
                <UIcon v-if="step === 'review'" name="i-lucide-check" class="size-3" />
                <span v-else>1</span>
              </span>
              <span>Share</span>
            </button>
          </li>
          <li aria-hidden="true" class="h-px w-8 shrink-0 sm:w-12 bg-default" :class="step === 'review' ? 'bg-primary/60' : ''" />
          <li>
            <button
              type="button"
              class="group flex min-h-9 items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-default"
              :class="[step === 'review' ? 'text-highlighted' : canReuseReview ? 'text-muted hover:text-default' : 'text-muted opacity-60']"
              :disabled="!canReuseReview"
              :aria-current="step === 'review' ? 'step' : undefined"
              @click="goToReview"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-caption font-bold transition-colors"
                :class="step === 'review'
                  ? 'border-primary bg-transparent text-primary'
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
      :class="props.mobile ? 'px-[var(--mobile-page-x)] py-3.5' : 'px-5 py-6'"
    >
      <nav
        v-if="props.mobile"
        aria-label="Setup steps"
        class="-mx-[var(--mobile-page-x)] -mt-3.5 mb-3.5 border-b border-default bg-elevated/50 px-[var(--mobile-page-x)] py-2.5"
      >
        <ol class="mx-auto flex w-fit max-w-full items-center justify-center gap-2">
          <li>
            <button
              type="button"
              class="group flex min-h-11 items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35"
              :class="step === 'share' ? 'text-highlighted' : 'text-muted hover:text-default'"
              :aria-current="step === 'share' ? 'step' : undefined"
              @click="goToShare"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-caption font-bold transition-colors"
                :class="step === 'review'
                  ? 'border-primary bg-primary text-inverted shadow-xs'
                  : 'border-primary bg-transparent text-primary'"
              >
                <UIcon v-if="step === 'review'" name="i-lucide-check" class="size-3" />
                <span v-else>1</span>
              </span>
              <span>Share</span>
            </button>
          </li>
          <li aria-hidden="true" class="h-px w-8 shrink-0 bg-[color:var(--mobile-ledger-divider)]" :class="step === 'review' ? 'bg-primary/60' : ''" />
          <li>
            <button
              type="button"
              class="group flex min-h-11 items-center justify-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/35 disabled:cursor-default"
              :class="[step === 'review' ? 'text-highlighted' : canReuseReview ? 'text-muted hover:text-default' : 'text-muted opacity-60']"
              :disabled="!canReuseReview"
              :aria-current="step === 'review' ? 'step' : undefined"
              @click="goToReview"
            >
              <span
                class="grid size-6 shrink-0 place-items-center rounded-full border text-caption font-bold transition-colors"
                :class="step === 'review'
                  ? 'border-primary bg-transparent text-primary'
                  : 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-page)] text-[color:var(--mobile-ledger-muted)]'"
              >2</span>
              <span>Review</span>
            </button>
          </li>
        </ol>
      </nav>
      <UAlert v-if="props.conflict" class="mx-auto mb-4 w-full max-w-2xl" color="warning" variant="soft" title="This draft changed elsewhere" :description="`${props.error ?? 'Reload the latest draft to continue.'} Reloading replaces unsaved changes on this device.`">
        <template #actions><UButton size="xs" color="warning" variant="outline" @click="emit('reload')">Reload latest</UButton></template>
      </UAlert>
      <!-- Errors lead the step (above Birth date on Share) and wait until processing settles. -->
      <div
        v-if="props.error && !props.conflict && !processingShown"
        ref="errorBanner"
        class="mx-auto mb-4 flex w-full max-w-2xl flex-wrap items-center gap-2 rounded-md border border-error/35 bg-error/10 px-3.5 py-2.5 text-error"
        :class="props.mobile ? 'text-[13px]' : 'text-sm'"
        role="alert"
        aria-live="assertive"
      >
        <UIcon name="i-lucide-circle-alert" class="size-4 shrink-0" />
        <p class="min-w-0 flex-1">{{ props.error }}</p>
        <UButton v-if="step === 'share' && !props.conflict && !props.statusCheckAvailable && sourceReady" size="sm" color="neutral" variant="outline" @click="createDraft">Try again</UButton>
        <UButton v-else-if="props.commitRetryAvailable && !quotaBlocksCommit" size="sm" color="neutral" variant="outline" :disabled="!canCommit" @click="emit('commit', clonePlainData(items))">Retry confirmation</UButton>
        <UButton v-else-if="step !== 'share' && !props.conflict" size="sm" color="neutral" variant="outline" @click="emit('save-review', clonePlainData(items))">Retry save</UButton>
      </div>
      <div v-if="processingShown" class="flex min-h-72 flex-col items-center justify-center gap-4 text-center" aria-live="polite">
        <UIcon v-if="!props.statusCheckAvailable" name="i-lucide-circle-dashed" class="size-7 animate-spin text-primary" />
        <UIcon v-else name="i-lucide-cloud-off" class="size-7 text-muted" />
        <div>
          <h3 class="font-semibold text-highlighted" :class="props.mobile ? 'text-lg' : 'text-xl'">{{ props.statusCheckAvailable ? 'Processing status unavailable' : sourceKind === 'life_setup_audio' ? 'Processing recording…' : 'Preparing your draft…' }}</h3>
          <p v-if="sourceKind === 'life_setup_audio' && !props.statusCheckAvailable" class="mt-1 text-muted" :class="props.mobile ? 'text-[13px]' : 'text-sm'">Analyzing key moments and timeframes…</p>
        </div>
        <AppButton tone="secondary" :class="props.mobile ? 'min-h-11 px-4 text-sm font-medium' : ''" @click="emit('cancel-processing')">Cancel and go back</AppButton>
      </div>

      <div v-else-if="step === 'share'" class="mx-auto flex w-full max-w-xl flex-col gap-0">
        <div class="space-y-2" :class="props.mobile ? 'pb-4' : 'pb-5'">
          <label class="block text-highlighted" :class="props.mobile ? 'text-[13px] font-semibold' : 'text-sm font-medium'">Birth date <span class="text-error" aria-hidden="true">*</span><span class="sr-only">(Required)</span></label>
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
          <p v-else-if="birthDateAgeHint" class="text-xs text-warning" aria-live="polite">{{ birthDateAgeHint }}</p>
        </div>

        <div class="h-px w-full" :class="props.mobile ? 'bg-[color:var(--mobile-ledger-divider)]' : 'bg-[color:var(--ui-border)]'" />

        <div class="space-y-3" :class="props.mobile ? 'pt-4' : 'pt-5'">
          <div class="space-y-1.5">
            <h3 class="font-semibold text-highlighted" :class="props.mobile ? 'text-lg' : 'text-xl'">A few moments that shaped you</h3>
            <p class="text-muted" :class="props.mobile ? 'text-[13px] leading-5' : 'text-sm leading-6'">A move, a school, a first job, a person who mattered. Say the month and year when you can, and whether a chapter is still going. You can fill in gaps in review.</p>
          </div>

          <div v-if="!props.mobile" class="mx-auto flex h-11 w-fit max-w-full items-center gap-1 rounded-full border border-default/70 bg-default/90 p-1" role="radiogroup" aria-label="How to share">
            <button
              type="button"
              class="inline-flex h-full items-center rounded-full px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_audio' ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'bg-transparent text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
              role="radio"
              :aria-checked="sourceKind === 'life_setup_audio'"
              @click="sourceKind = 'life_setup_audio'"
            >
              Record
            </button>
            <button
              type="button"
              class="inline-flex h-full items-center rounded-full px-3 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_text' ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'bg-transparent text-muted hover:bg-muted/35 hover:text-default hover:ring-1 hover:ring-default/80'"
              role="radio"
              :aria-checked="sourceKind === 'life_setup_text'"
              @click="sourceKind = 'life_setup_text'"
            >
              Write
            </button>
          </div>

          <MobileSegmentedControl v-if="props.mobile" v-model="sourceKind" :items="[{ label: 'Record', value: 'life_setup_audio' }, { label: 'Write', value: 'life_setup_text' }]" aria-label="How to share" block compact />

          <div :class="props.mobile ? '' : 'grid'">
            <div
              v-if="sourceKind === 'life_setup_text' || !props.mobile"
              class="space-y-1.5"
              :class="!props.mobile ? ['col-start-1 row-start-1', sourceKind !== 'life_setup_text' ? 'invisible pointer-events-none' : ''] : ''"
              :inert="!props.mobile && sourceKind !== 'life_setup_text'"
              :aria-hidden="!props.mobile && sourceKind !== 'life_setup_text' ? 'true' : undefined"
            >
              <UTextarea
                v-model="typedText"
                :maxlength="STORY_INGESTION_TEXT_MAX_LENGTH"
                :rows="6"
                :autoresize="props.mobile"
                variant="none"
                class="w-full ph-no-capture"
                :data-app-scrolling="props.mobile ? undefined : 'true'"
                placeholder="Rough notes or bullet points work fine — doesn't need to be exact or neat…"
                aria-label="Memories and periods from your life"
                :ui="{ base: props.mobile
                  ? 'rounded-md border border-[color:var(--mobile-ledger-border)] !ring-0 bg-[color:var(--mobile-ledger-field)] px-3.5 py-3 text-sm leading-6 shadow-none text-[color:var(--mobile-ledger-heading)] placeholder:text-[color:var(--mobile-ledger-placeholder)] outline-none focus:border-primary focus:outline-none focus:ring-0 focus-visible:!ring-0'
                  : 'h-44 resize-none overflow-y-auto overscroll-contain rounded-md border border-default bg-default px-3.5 py-3 text-sm leading-6 shadow-none focus:border-primary' }"
              />
              <p v-if="nearTextLimit" class="text-right text-xs text-muted">{{ typedText.length.toLocaleString() }} / {{ STORY_INGESTION_TEXT_MAX_LENGTH.toLocaleString() }}</p>
            </div>
            <div
              v-if="sourceKind === 'life_setup_audio' || !props.mobile"
              class="relative rounded-md border p-5 text-center sm:p-6"
              :class="[
                props.mobile
                  ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]'
                  : 'col-start-1 row-start-1 flex min-h-44 flex-col justify-center border-default bg-elevated/60',
                !props.mobile && sourceKind !== 'life_setup_audio' ? 'invisible pointer-events-none' : ''
              ]"
              :inert="!props.mobile && sourceKind !== 'life_setup_audio'"
              :aria-hidden="!props.mobile && sourceKind !== 'life_setup_audio' ? 'true' : undefined"
            >
              <div class="absolute right-3.5 top-3 text-right text-xs leading-tight text-muted">
                <span class="font-normal tabular-nums text-muted">10:00</span>
                <span class="block text-xs text-muted">Limit</span>
              </div>
              <p class="font-display font-bold tabular-nums text-highlighted" :class="props.mobile ? 'text-2xl' : 'text-3xl'">{{ Math.floor(recorder.elapsedMs.value / 60000) }}:{{ String(Math.floor((recorder.elapsedMs.value % 60000) / 1000)).padStart(2, '0') }}</p>
              <div class="mt-4 flex flex-wrap justify-center gap-2">
                <AppButton v-if="recorder.status.value === 'idle'" tone="primary" :class="props.mobile ? 'min-h-11 px-5 text-sm font-semibold' : ''" :disabled="!birthDateValid || birthDateSaving" @click="startRecording">
                  <UIcon name="i-lucide-mic" class="size-4" />
                  <span>Record</span>
                </AppButton>
                <AppButton v-if="recorder.status.value === 'recording' || recorder.status.value === 'paused'" tone="secondary" class="!text-error" :class="props.mobile ? 'min-h-11 px-5 text-sm font-semibold' : ''" @click="stopRecording">
                  <UIcon name="i-lucide-square" class="size-4" />
                  <span>Stop</span>
                </AppButton>
                <AppButton v-if="recorder.status.value === 'recording' && recorder.pauseSupported.value" tone="secondary" :class="props.mobile ? 'min-h-11 px-4 text-sm font-medium' : ''" @click="recorder.pause">
                  Pause
                </AppButton>
                <AppButton v-if="recorder.status.value === 'paused'" tone="secondary" :class="props.mobile ? 'min-h-11 px-4 text-sm font-medium' : ''" @click="recorder.resume">
                  Resume
                </AppButton>
                <AppButton v-if="recorder.take.value" tone="secondary" :class="props.mobile ? 'min-h-11 px-4 text-sm font-medium' : ''" @click="recorder.discardTake">
                  Cancel
                </AppButton>
                <AppButton v-if="recorder.take.value" tone="secondary" :class="props.mobile ? 'min-h-11 px-4 text-sm font-medium' : ''" :disabled="!birthDateValid || birthDateSaving" @click="startRecording">
                  Record again
                </AppButton>
              </div>
              <audio v-if="recorder.take.value" ref="recordingPlayback" class="mt-4 w-full" :src="recorder.take.value.playbackUrl" controls preload="metadata" />
              <p v-if="recorder.error.value" class="mt-3 text-sm text-error" aria-live="polite">{{ recorder.error.value }}</p>
            </div>
          </div>
        </div>
      </div>

      <div v-else class="mx-auto w-full max-w-2xl space-y-4">
        <UAlert v-if="props.draft.issues.length" color="warning" variant="subtle" icon="i-lucide-triangle-alert" :description="props.draft.issues.map((issue) => issueLabels[issue]).join(' ')" />

        <div
          v-if="props.purchasePending && quotaBlocksCommit"
          class="flex items-center gap-3 rounded-card border border-default/70 bg-elevated/70 p-4 text-start"
          role="status"
          aria-live="polite"
        >
          <UIcon name="i-lucide-circle-dashed" class="size-5 shrink-0 animate-spin text-primary" aria-hidden="true" />
          <p class="text-sm leading-relaxed text-muted">Confirming your Pro purchase. Your selection is kept; you can save everything once it's confirmed.</p>
        </div>

        <div
          v-else-if="quotaOfferVisible && !choosingFree"
          class="space-y-3.5 rounded-card border border-default/70 bg-elevated/70 p-4 text-start"
          data-testid="life-setup-offer"
        >
          <div class="space-y-0.5">
            <h4 class="text-base font-semibold text-highlighted">
              Your story has {{ selectedCount }} {{ selectedCount === 1 ? 'item' : 'items' }}
            </h4>
            <p class="text-sm leading-relaxed text-muted">
              Your trial keeps {{ remainingCapacity }} more. Pick the ones to keep, or keep everything with Pro.
            </p>
          </div>
          <div class="grid gap-2 sm:grid-cols-2">
            <AppButton tone="secondary" class="justify-center text-sm" @click="choosingFree = true">
              Choose up to {{ remainingCapacity }} to save
            </AppButton>
            <AppButton tone="secondary" class="justify-center text-sm" @click="emit('upgrade', selectedCount, clonePlainData(items))">
              {{ saveAllLabel }}
            </AppButton>
          </div>
        </div>

        <div
          v-else-if="quotaOfferVisible"
          class="flex flex-wrap items-center justify-between gap-2 rounded-card border border-default/70 bg-elevated/70 px-4 py-3 text-start"
          role="status"
        >
          <p class="text-sm text-muted">
            Choose up to {{ remainingCapacity }} to save · deselect {{ quotaOverage }} more.
          </p>
          <UButton size="sm" color="primary" variant="link" class="px-0" @click="emit('upgrade', selectedCount, clonePlainData(items))">
            {{ saveAllLabel }}
          </UButton>
        </div>

        <div
          v-else-if="remainingCapacity === 0 && !props.purchasePending"
          class="flex flex-col sm:flex-row sm:items-center justify-between gap-3.5 rounded-card border border-default/70 bg-elevated/70 p-4 text-start"
          role="status"
        >
          <div class="flex items-center gap-3.5 min-w-0">
            <div class="grid size-10 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary">
              <UIcon name="i-lucide-info" class="size-5" aria-hidden="true" />
            </div>
            <div class="space-y-0.5 min-w-0">
              <h4 class="text-base font-semibold text-highlighted">
                Story limit reached
              </h4>
              <p class="text-sm leading-relaxed text-muted">
                Your Story is full for now. Remove items elsewhere or get Pro to add more.
              </p>
            </div>
          </div>
          <UButton
            size="md"
            color="neutral"
            variant="outline"
            class="shrink-0 self-start sm:self-center font-medium"
            @click="emit('upgrade', selectedCount, clonePlainData(items))"
          >
            View options
          </UButton>
        </div>

        <div
          v-if="trialOfferVisible"
          class="flex flex-wrap items-center justify-between gap-2 rounded-card border border-default/70 bg-elevated/70 px-4 py-3 text-start"
          data-testid="life-setup-trial-offer"
        >
          <p class="min-w-0 text-sm text-muted">
            Everything you pick saves during your free trial. Pro keeps your story growing after it.
          </p>
          <UButton size="sm" color="primary" variant="link" class="px-0" @click="emit('upgrade', selectedCount, clonePlainData(items))">
            {{ keepWithProLabel }}
          </UButton>
        </div>

        <div
          class="flex items-center justify-between gap-3 border-b pb-3.5"
          :class="props.mobile ? 'border-[color:var(--mobile-ledger-divider)]' : 'border-default'"
        >
          <div class="flex items-center gap-2.5">
            <UCheckbox
              :model-value="allSelected ? true : selectedCount > 0 ? 'indeterminate' : false"
              :aria-label="allSelected ? 'Deselect all' : 'Select all'"
              :size="props.mobile ? 'md' : 'lg'"
              @update:model-value="toggleSelectAll"
            />
            <span class="whitespace-nowrap font-semibold text-highlighted" :class="props.mobile ? 'text-[13px]' : 'text-xs'">
              {{ selectedCount }}/{{ items.length }} selected
            </span>
          </div>

          <AppButton
            icon="i-lucide-plus"
            label="My Story"
            :size="props.mobile ? 'md' : 'sm'"
            :class="props.mobile ? 'min-h-10 justify-center px-4 text-xs font-semibold' : ''"
            :disabled="items.length >= 40 || !!props.addingKind || props.committing || props.conflict"
            :loading="!!props.addingKind"
            @click="emit('add-item', 'memory')"
          />
        </div>

        <div class="space-y-4">
          <article
            v-for="item in sortedItems"
            :key="item.id"
            class="group relative rounded-card border transition-[border-color,background-color] duration-150"
            :class="[
              props.mobile
                ? 'overflow-hidden border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-card)] shadow-[var(--mobile-ledger-shadow)]'
                : 'overflow-hidden border-default bg-elevated/45',
              editingId === item.id
                ? 'border-primary/50 ring-1 ring-primary/30'
                : ''
            ]"
            :aria-describedby="itemHasIssues(item) ? `issues-${item.id}` : undefined"
          >
            <div :class="props.mobile ? 'p-3.5' : 'p-4 sm:p-5'">
              <!-- Proposal metadata & selection toggle eyebrow row -->
              <div class="mb-2.5 flex items-center justify-between gap-3">
                <div
                  class="inline-flex max-w-full flex-wrap items-center overflow-visible rounded-md border px-2.5 py-1 text-caption font-medium"
                  :class="props.mobile
                    ? 'border-[color:var(--mobile-ledger-border)] bg-[color:var(--mobile-ledger-field)] text-[color:var(--mobile-ledger-muted)]'
                    : 'border-[color:var(--app-soft-secondary-border)] bg-[color:var(--app-soft-secondary-bg)] text-default'"
                >
                  <span class="inline-flex min-w-0 items-center gap-1 pr-1.5">
                    <UIcon :name="item.kind === 'phase' ? appIcons.phase : appIcons.memory" class="size-3 shrink-0 opacity-80" />
                    <span class="truncate">{{ item.kind === 'phase' ? 'Phase' : 'Memory' }}</span>
                  </span>
                  <template v-if="itemCategory(item.categoryId)">
                    <span class="mx-1.5 h-3 w-px shrink-0 bg-current/25" aria-hidden="true" />
                    <span class="inline-flex min-w-0 items-center gap-1.5 pl-1.5">
                      <span
                        v-if="itemCategory(item.categoryId)?.swatch"
                        class="size-1.5 shrink-0 rounded-full"
                        :style="{ backgroundColor: `var(--story-phase-${itemCategory(item.categoryId)?.swatch}-500)` }"
                        aria-hidden="true"
                      />
                      <span class="truncate">{{ itemCategory(item.categoryId)?.label }}</span>
                    </span>
                  </template>
                  <template v-if="itemDateLabel(item)">
                    <span class="mx-1.5 h-3 w-px shrink-0 bg-current/25" aria-hidden="true" />
                    <time class="min-w-0 truncate px-1.5 tabular-nums">{{ itemDateLabel(item) }}</time>
                  </template>
                </div>

                <UCheckbox
                  v-model="item.included"
                  :aria-label="`Include ${item.title || 'untitled item'}`"
                  :size="props.mobile ? 'md' : 'lg'"
                  class="shrink-0"
                  @click.stop
                />
              </div>

              <!-- Title -->
              <h4
                class="min-w-0 break-words font-display leading-snug text-highlighted"
                :class="props.mobile ? 'text-[15px] font-extrabold' : 'text-base font-semibold'"
              >
                {{ item.title || 'Untitled proposal' }}
              </h4>

              <!-- Body description & actions -->
              <p v-if="item.description" class="mt-3 leading-relaxed text-muted" :class="props.mobile ? 'text-[13px]' : 'text-sm'">
                {{ item.description }}
              </p>

              <div
                class="mt-3.5 flex items-center justify-end gap-2 border-t pt-3"
                :class="props.mobile
                  ? 'border-[color:var(--mobile-ledger-divider)]'
                  : 'border-default/60'"
              >
                <UButton
                  variant="soft"
                  color="error"
                  size="xs"
                  icon="i-lucide-trash-2"
                  :class="props.mobile ? 'min-h-8 px-2.5 text-caption font-medium' : '!py-1.5 px-2.5 text-xs font-medium'"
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
                  :class="props.mobile ? 'min-h-8 px-2.5 text-caption font-medium' : '!py-1.5 px-2.5 text-xs font-medium'"
                  aria-label="Edit proposal"
                  @click="editingId = item.id"
                >
                  Edit
                </UButton>
              </div>
            </div>

            <div
              v-if="itemHasIssues(item)"
              :id="`issues-${item.id}`"
              class="-mx-px -mb-px flex items-center gap-2 rounded-b-md border-x border-b border-warning/40 bg-warning/10 px-2.5 py-1.5 text-xs text-warning"
              :title="itemIssuesText(item)"
            >
              <UIcon name="i-lucide-alert-triangle" class="size-3.5 shrink-0 text-warning" />
              <p class="min-w-0 flex-1" :class="props.mobile ? 'whitespace-normal' : 'truncate'">
                {{ itemIssuesText(item) }}
              </p>
            </div>

          </article>
        </div>
      </div>
    </main>

    <!-- First run is the welcome page inside the app shell, which already clears the home indicator. -->
    <footer
      class="flex flex-col"
      :class="!props.mobile
        ? 'gap-2 border-t border-default bg-default px-5 py-4'
        : ['mobile-surface-footer gap-3 bg-[color:var(--mobile-ledger-card)] px-[var(--mobile-page-x)] pt-3',
           props.firstRun ? 'pb-4' : 'pb-[max(1.5rem,calc(var(--native-safe-area-bottom)+0.75rem))]']"
    >
      <div class="flex min-h-11 w-full items-center justify-between gap-3" :class="props.fullPage && !props.mobile ? 'mx-auto max-w-2xl' : ''">
        <AppButton tone="secondary" :class="props.mobile ? 'min-h-11 shrink-0 px-4 text-sm font-medium' : ''" @click="closeRequested">{{ props.firstRun ? 'Skip for now' : 'Cancel' }}</AppButton>
        <AppButton
          v-if="step === 'share' && props.draft.state !== 'processing'"
          tone="primary"
          :disabled="!canContinueFromShare"
          :loading="props.processing || birthDateSaving"
          :class="props.mobile ? 'min-h-11 shrink-0 px-5 text-sm font-semibold justify-center' : ''"
          @click="createDraft"
        >
          <span>{{ shareActionLabel }}</span>
          <UIcon name="i-lucide-arrow-right" class="size-4" />
        </AppButton>
        <AppButton
          v-else-if="step !== 'share' && props.draft.state !== 'processing'"
          tone="primary"
          :disabled="!canCommit"
          :loading="props.committing"
          :class="props.mobile ? 'min-h-11 shrink-0 px-5 text-sm font-semibold justify-center' : ''"
          @click="emit('commit', clonePlainData(items))"
        >
          {{ commitActionLabel }}
        </AppButton>
      </div>
      <p v-if="showAiNotice && step === 'share' && props.draft.state !== 'processing'" class="text-center text-xs text-muted">Create draft sends what you share to a third-party AI service. It is not used to train AI or for ads, and your name and email are not sent.</p>
    </footer>

    <MobileStoryEditor
      v-if="props.mobile && editingItem"
      :key="editingItem.id"
      :open="true"
      :kind="editingItem.kind"
      :draft-item="editingItem"
      :categories="categories"
      :phases="phases"
      @update:open="!$event && cancelCurrentEditing()"
      @save-draft="saveMobileDraft"
    />

    <UModal
      v-if="!props.mobile"
      :open="!!editingItem"
      :title="editingItem?.kind === 'phase' ? 'Edit Phase' : 'Edit Memory'"
      description="Update this Life Setup proposal."
      :close="false"
      :content="editorModalContentOptions"
      :ui="editorModalUi"
      @update:open="!$event && cancelCurrentEditing()"
    >
      <template #body>
        <EventModal
          v-if="editingItem?.kind === 'memory'"
          :open="true"
          embedded
          mode="draft"
          :default-draft="editingMemoryDraft"
          allow-kind-change
          @update:open="handleEditingModalOpen('memory', $event)"
          @save="saveMemoryDraft"
          @change-kind="switchToPhase"
        />

        <PhaseModal
          v-if="editingItem?.kind === 'phase'"
          :open="true"
          embedded
          mode="draft"
          :default-draft="editingPhaseDraft"
          :phases="phases"
          allow-kind-change
          @update:open="handleEditingModalOpen('phase', $event)"
          @save="savePhaseDraft"
          @change-kind="switchToMemory"
        />
      </template>
    </UModal>

    <UModal
      v-if="!props.planDialogActive"
      v-model:open="exitChoiceOpen"
      title="Leave Life Setup?"
      :dismissible="!saveLaterPending"
      :close="{ color: 'error', variant: props.mobile ? 'soft' : 'ghost' }"
      :ui="lifeSetupDecisionDialogUi"
    >
      <template #description><span aria-live="polite">{{ exitDescription }}</span></template>
      <template #footer>
        <div class="w-full gap-2" :class="props.mobile ? 'grid grid-cols-2' : 'flex flex-wrap justify-end'">
          <AppButton tone="danger" :disabled="saveLaterPending" :class="props.mobile ? 'min-h-11 justify-center text-sm font-medium' : ''" @click="exitChoiceOpen = false; discardConfirmOpen = true">Discard draft</AppButton>
          <AppButton tone="primary" :loading="saveLaterPending" :class="props.mobile ? 'min-h-11 justify-center text-sm font-semibold' : ''" @click="saveAndClose">{{ props.conflict ? 'Leave without local edits' : 'Save for later' }}</AppButton>
        </div>
      </template>
    </UModal>
    <MobileConfirmDialog v-if="props.mobile" v-model:open="discardConfirmOpen" :title="discardConfirmTitle" :description="discardConfirmDescription" confirm-label="Discard draft" :loading="false" @confirm="discardRequested" />
    <UModal
      v-else
      v-model:open="discardConfirmOpen"
      :title="discardConfirmTitle"
      :description="discardConfirmDescription"
      :ui="{ overlay: 'z-[160]', content: 'z-[161] w-[calc(100vw-2rem)] max-w-sm' }"
    >
      <template #footer>
        <div class="flex w-full justify-end gap-2">
          <AppButton tone="secondary" @click="discardConfirmOpen = false">Cancel</AppButton>
          <AppButton tone="danger" icon="i-lucide-trash-2" @click="discardRequested">Discard draft</AppButton>
        </div>
      </template>
    </UModal>
  </div>
</template>
