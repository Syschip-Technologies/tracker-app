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
import { formatStoryDateInput, projectStoryDate } from '~~/lib/domain/storyDates';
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
  saving: boolean;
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
  'replace-source': [items: StoryIngestionItem[]];
  'add-item': [kind: 'memory' | 'phase'];
  'check-status': [];
  upgrade: [];
}>();

const recorder = useLifeSetupRecorder();
const items = ref<StoryIngestionItem[]>(clonePlainData(props.draft.items));
const editingId = ref<string | null>(null);
const exitChoiceOpen = ref(false);
const discardConfirmOpen = ref(false);
const replaceConfirmOpen = ref(false);
const pendingKindChange = ref<{ id: string; kind: 'phase' | 'memory' } | null>(null);
let applyingServerDraft = false;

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
      replaceAll
    });
    items.value = reconciled.items;
    if (reconciled.newItemId) editingId.value = reconciled.newItemId;
  }
  queueMicrotask(() => { applyingServerDraft = false; });
}, { flush: 'sync' });
watch(items, (next) => {
  if (applyingServerDraft || props.draft.state !== 'review') return;
  if (next.some((item) => refreshIssues(item))) return;
  emit('save-review', clonePlainData(next));
}, { deep: true });

const step = computed(() => props.draft.state === 'review' || props.draft.state === 'committed' ? 'review' : 'share');
const selectedCount = computed(() => items.value.filter((item) => item.included).length);
const excludedCount = computed(() => items.value.length - selectedCount.value);
const quota = computed(() => evaluateStorySetupQuota(selectedCount.value, props.storyUsage, props.storyLimit));
const quotaReady = computed(() => quota.value.ready);
const remainingCapacity = computed(() => quota.value.remaining);
const quotaOverage = computed(() => quota.value.overage);
const quotaBlocksCommit = computed(() => quota.value.blocksCommit);
const quotaSummary = computed(() => {
  if (!quotaReady.value) return 'Checking your Story allowance…';
  const used = Number(props.storyUsage);
  const limit = Number(props.storyLimit);
  const remaining = remainingCapacity.value ?? 0;
  return `${used} of ${limit} Story items used · ${remaining} ${remaining === 1 ? 'space' : 'spaces'} left`;
});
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
  && !props.saving && !props.processing && !props.committing && !props.conflict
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

const sortedItems = computed(() => [...items.value].sort((left, right) => {
  const leftDate = left.kind === 'memory' ? left.eventDate?.value : left.startDate?.value;
  const rightDate = right.kind === 'memory' ? right.eventDate?.value : right.startDate?.value;
  return (leftDate ?? '9999').localeCompare(rightDate ?? '9999') || left.title.localeCompare(right.title);
}));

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
  emit('process', sourceKind.value === 'life_setup_audio' ? recorder.take.value : null);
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
  if (recorder.status.value === 'recording' || recorder.status.value === 'paused') await recorder.stop();
  if (props.processing) { discardConfirmOpen.value = true; return; }
  if (step.value === 'review') { exitChoiceOpen.value = true; return; }
  if (recorder.take.value) { exitChoiceOpen.value = true; return; }
  emit('save-later', null);
}

async function saveAndClose() {
  emit('save-later', step.value === 'review' ? clonePlainData(items.value) : null);
  exitChoiceOpen.value = false;
}

async function discardRequested() {
  await recorder.cancel();
  emit('discard');
}

defineExpose({ requestClose: closeRequested, discardRecording: recorder.discardTake });

watch(() => props.draft.state, async (state) => {
  if (state === 'review' && recorder.take.value) await recorder.discardTake();
});
watch(sourceKind, async (kind) => {
  if (kind !== 'life_setup_audio' && (recorder.status.value === 'recording' || recorder.status.value === 'paused')) {
    await recorder.stop();
  }
});
</script>

<template>
  <div class="flex h-full min-h-0 flex-col bg-[color:var(--habit-modal-flat-bg)] text-default ph-no-capture" data-private="life-setup">
    <!-- Header -->
    <div class="relative shrink-0 overflow-hidden bg-default/95 border-b border-default/70">
      <header class="relative flex h-16 items-center justify-between px-4 sm:px-5" :class="props.mobile ? 'pt-[max(12px,var(--native-safe-area-top,0px))]' : ''">
        <div class="flex items-center gap-2">
          <AppButton
            v-if="step === 'review'"
            tone="secondary"
            size="xs"
            @click="replaceConfirmOpen = true"
          >
            <UIcon name="i-lucide-arrow-left" class="size-3.5" />
            <span class="hidden sm:inline">Edit input</span>
          </AppButton>
        </div>

        <h2 class="truncate font-display text-lg font-semibold text-highlighted sm:text-xl">
          {{ step === 'review' ? 'Review Proposals' : 'Story View Setup' }}
        </h2>

        <div class="flex items-center justify-end">
          <UButton
            class="mobile-icon-button mobile-icon-button--close"
            color="error"
            variant="soft"
            square
            icon="i-lucide-x"
            aria-label="Close Story View Setup"
            :disabled="props.committing"
            @click="closeRequested"
          />
        </div>
      </header>
    </div>

    <!-- Main Content -->
    <main class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-6">
      <!-- Processing State -->
      <div v-if="props.processing || props.draft.state === 'processing'" class="flex min-h-72 flex-col items-center justify-center gap-4 text-center" aria-live="polite">
        <UIcon v-if="!props.statusCheckAvailable" name="i-lucide-circle-dashed" class="size-7 animate-spin text-primary" />
        <UIcon v-else name="i-lucide-cloud-off" class="size-7 text-muted" />
        <div>
          <h3 class="font-display text-xl font-semibold text-highlighted">{{ props.statusCheckAvailable ? 'Processing status unavailable' : sourceKind === 'life_setup_audio' ? 'Uploading recording…' : 'Preparing your draft…' }}</h3>
          <p v-if="sourceKind === 'life_setup_audio' && !props.statusCheckAvailable" class="mt-1 text-sm text-muted">Analyzing key moments and timeframes…</p>
        </div>
        <AppButton v-if="props.statusCheckAvailable" tone="secondary" @click="emit('check-status')">Check status</AppButton>
      </div>

      <!-- Step 1: Share -->
      <div v-else-if="step === 'share'" class="flex flex-col gap-0 max-w-xl mx-auto">
        <div class="space-y-2 pb-5">
          <label class="block text-xs font-semibold uppercase tracking-[0.12em] text-muted">Birth date <span class="text-error">Required</span></label>
          <div class="w-full sm:w-56">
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
          <p v-else class="text-xs text-muted">Used to place age-based memories on your timeline.</p>
        </div>

        <div class="h-px w-full bg-[color:var(--home-panel-divider,var(--ui-border))]" />

        <div class="space-y-3 pt-5">
          <div class="space-y-1">
            <label class="block text-xs font-semibold uppercase tracking-[0.12em] text-muted">Share your story</label>
            <p class="text-sm leading-relaxed text-muted">Mention key places you've lived, education, career milestones, trips, or meaningful relationships. Approximate years work fine.</p>
          </div>

          <div v-if="!props.mobile" class="mx-auto flex h-9 w-max items-center gap-1 rounded-full border border-default/70 bg-default/90 p-0.5" role="radiogroup" aria-label="How to share">
            <button
              type="button"
              class="inline-flex h-full items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_audio' ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'bg-transparent text-muted hover:text-default'"
              role="radio"
              :aria-checked="sourceKind === 'life_setup_audio'"
              @click="sourceKind = 'life_setup_audio'"
            >
              Record
            </button>
            <button
              type="button"
              class="inline-flex h-full items-center rounded-full px-3.5 text-sm font-semibold transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
              :class="sourceKind === 'life_setup_text' ? 'bg-[var(--app-primary-surface)] text-[var(--app-primary-surface-text)] ring-1 ring-[var(--app-primary-surface-border)] shadow-sm' : 'bg-transparent text-muted hover:text-default'"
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
              :ui="{ base: 'rounded-md border-0 !border-transparent !ring-0 bg-[color:var(--mobile-ledger-field)] px-3.5 py-3 text-sm leading-6 shadow-none text-[color:var(--mobile-ledger-heading)] placeholder:text-[color:var(--mobile-ledger-placeholder)] outline-none focus:border-0 focus:!border-transparent focus:outline-none focus:ring-0 focus-visible:!ring-0' }"
            />
            <p v-if="nearTextLimit" class="text-right text-xs text-muted">{{ typedText.length.toLocaleString() }} / {{ STORY_INGESTION_TEXT_MAX_LENGTH.toLocaleString() }}</p>
          </div>
          <div v-else class="relative rounded-md border border-default/70 bg-[color:var(--mobile-ledger-field)] p-6 text-center">
            <div class="absolute right-3.5 top-3 text-right text-[11px] leading-tight text-muted">
              <span class="font-medium tabular-nums text-muted">10:00</span>
              <span class="block text-[10px] text-muted">Limit</span>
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

      <!-- Step 2: Review & Select -->
      <div v-else class="space-y-3.5">
        <UAlert v-if="props.draft.issues.length" color="warning" variant="soft" :description="props.draft.issues.map((issue) => issueLabels[issue]).join(' ')" />
        <UAlert v-if="props.conflict" color="warning" variant="soft" title="This draft changed elsewhere" description="Your local edits are preserved. Reload the latest draft before continuing.">
          <template #actions><UButton size="xs" color="warning" variant="outline" @click="emit('reload')">Reload latest</UButton></template>
        </UAlert>

        <!-- Top Bar: Selection Count, Quick Action, and Quota -->
        <div class="flex flex-wrap items-center justify-between gap-3 border-b border-default/60 pb-3">
          <div class="flex items-center gap-3">
            <span class="text-sm font-semibold text-highlighted">{{ selectedCount }} of {{ items.length }} selected</span>
            <button
              type="button"
              class="text-xs text-primary hover:underline font-medium focus:outline-none"
              @click="toggleSelectAll"
            >
              {{ allSelected ? 'Deselect all' : 'Select all' }}
            </button>
          </div>

          <div class="flex items-center gap-2">
            <span class="text-xs text-muted tabular-nums" aria-live="polite">{{ quotaSummary }}</span>
            <div class="h-3.5 w-px bg-default/70" />
            <AppButton
              tone="secondary"
              size="xs"
              :disabled="items.length >= 40 || props.saving || props.committing"
              @click="emit('add-item', 'memory')"
            >
              <UIcon name="i-lucide-plus" class="size-3" />
              <span>Memory</span>
            </AppButton>
            <AppButton
              tone="secondary"
              size="xs"
              :disabled="items.length >= 40 || props.saving || props.committing"
              @click="emit('add-item', 'phase')"
            >
              <UIcon name="i-lucide-plus" class="size-3" />
              <span>Phase</span>
            </AppButton>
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

        <!-- Proposals List -->
        <div class="space-y-2">
          <article
            v-for="item in sortedItems"
            :key="item.id"
            class="group rounded-lg border transition-colors p-3.5 bg-[color:var(--mobile-ledger-field)]"
            :class="[
              item.included
                ? 'border-default/80 bg-default/50'
                : 'border-default/40 opacity-70 hover:opacity-100',
              editingId === item.id ? 'ring-1 ring-primary/60' : ''
            ]"
            :aria-describedby="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id) ? `issues-${item.id}` : undefined"
          >
            <div class="flex min-w-0 items-start gap-3">
              <UCheckbox v-model="item.included" class="mt-0.5 shrink-0" :aria-label="`Include ${item.title || 'untitled item'}`" />
              <div class="min-w-0 flex-1">
                <div class="flex flex-wrap items-center gap-2">
                  <span
                    class="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold"
                    :class="item.kind === 'phase'
                      ? 'bg-purple-500/15 text-purple-600 dark:text-purple-300'
                      : 'bg-primary/15 text-primary'"
                  >
                    <UIcon :name="item.kind === 'phase' ? 'i-lucide-split' : 'i-lucide-camera'" class="size-3" />
                    <span>{{ item.kind === 'phase' ? 'Phase' : 'Memory' }}</span>
                  </span>
                  <span class="text-xs font-semibold text-highlighted">{{ itemDateLabel(item) }}</span>
                  <span
                    v-if="itemCategory(item.categoryId)"
                    class="text-[11px] text-muted"
                  >
                    · {{ itemCategory(item.categoryId)?.label }}
                  </span>
                </div>

                <h4 class="mt-1 break-words font-semibold text-sm leading-snug text-highlighted">
                  {{ item.title || 'Untitled proposal' }}
                </h4>

                <p v-if="item.description && editingId !== item.id" class="mt-1 text-xs leading-relaxed text-muted line-clamp-2">
                  {{ item.description }}
                </p>

                <div
                  v-if="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id)"
                  :id="`issues-${item.id}`"
                  class="mt-2 flex items-start gap-1.5 text-xs text-warning"
                >
                  <UIcon name="i-lucide-alert-circle" class="size-3.5 shrink-0 mt-0.5" />
                  <span class="min-w-0 flex-1">
                    {{ item.issues.map((i) => issueLabels[i]).join(' ') }}
                    <template v-if="phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id)">This conflicts with selected or existing Story items.</template>
                  </span>
                </div>
              </div>

              <AppButton
                tone="secondary"
                size="xs"
                class="shrink-0"
                :class="editingId === item.id ? '!border-primary !text-primary' : ''"
                @click="editingId = editingId === item.id ? null : item.id"
              >
                <UIcon :name="editingId === item.id ? 'i-lucide-check' : 'i-lucide-pencil'" class="size-3" />
                <span>{{ editingId === item.id ? 'Done' : 'Edit' }}</span>
              </AppButton>
            </div>

            <!-- Inline Edit Drawer -->
            <div v-if="editingId === item.id" class="mt-3.5 space-y-3 border-t border-default/60 pt-3" @input="refreshIssues(item)" @change="refreshIssues(item)">
              <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                <label class="text-xs font-semibold text-highlighted">Title</label>
                <UInput v-model="item.title" maxlength="120" class="w-full ph-no-capture" placeholder="Title" />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                <label class="text-xs font-semibold text-highlighted">Kind</label>
                <div class="flex gap-2">
                  <AppButton type="button" size="xs" :tone="item.kind === 'memory' ? 'primary' : 'secondary'" @click="requestKind(item, 'memory')">
                    <UIcon name="i-lucide-camera" class="size-3" />
                    <span>Memory</span>
                  </AppButton>
                  <AppButton type="button" size="xs" :tone="item.kind === 'phase' ? 'primary' : 'secondary'" @click="requestKind(item, 'phase')">
                    <UIcon name="i-lucide-split" class="size-3" />
                    <span>Phase</span>
                  </AppButton>
                </div>
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                <label class="text-xs font-semibold text-highlighted">{{ item.kind === 'memory' ? 'Date' : 'Start date' }}</label>
                <StorySetupDateField v-if="item.kind === 'memory'" v-model="item.eventDate" label="" />
                <StorySetupDateField v-else v-model="item.startDate" label="" />
              </div>

              <template v-if="item.kind === 'phase'">
                <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                  <label class="text-xs font-semibold text-highlighted">Phase end</label>
                  <USelect :model-value="item.phaseEndState ?? undefined" :items="[{ label: 'Ongoing', value: 'ongoing' }, { label: 'Ended', value: 'ended' }, { label: 'Not sure', value: 'unknown' }]" value-key="value" label-key="label" class="w-48 max-w-full" @update:model-value="updatePhaseEndState(item, $event)" />
                </div>
                <div v-if="item.phaseEndState === 'ended'" class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                  <label class="text-xs font-semibold text-highlighted">End date</label>
                  <StorySetupDateField v-model="item.endDate" label="" />
                </div>
              </template>

              <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-center gap-2">
                <label class="text-xs font-semibold text-highlighted">Category</label>
                <USelect v-model="item.categoryId" :items="categoryOptions" value-key="value" label-key="label" class="w-48 max-w-full" />
              </div>

              <div class="grid grid-cols-1 sm:grid-cols-[110px_minmax(0,1fr)] items-start gap-2">
                <label class="pt-2 text-xs font-semibold text-highlighted">Description</label>
                <UTextarea :model-value="item.description ?? ''" maxlength="2000" :rows="2" autoresize class="w-full ph-no-capture" placeholder="Add description..." @update:model-value="updateDescription(item, $event)" />
              </div>

              <div class="flex justify-end pt-1">
                <AppButton size="xs" tone="secondary" @click="editingId = null">
                  Done
                </AppButton>
              </div>
            </div>
          </article>
        </div>
      </div>
    </main>

    <!-- Footer -->
    <footer class="flex flex-col gap-2 border-t border-default/70 bg-default/95 px-4 py-3 sm:px-6 pb-[max(12px,var(--native-safe-area-bottom,0px))]">
      <div v-if="props.error" class="flex w-full flex-wrap items-center gap-2 text-sm text-error" aria-live="assertive">
        <p class="min-w-0 flex-1">{{ props.error }}</p>
        <UButton v-if="props.statusCheckAvailable" size="xs" color="error" variant="outline" @click="emit('check-status')">Check status</UButton>
        <UButton v-else-if="step === 'share'" size="xs" color="error" variant="outline" :disabled="props.processing" @click="createDraft">Try again</UButton>
        <UButton v-else-if="props.commitRetryAvailable && !quotaBlocksCommit" size="xs" color="error" variant="outline" :disabled="!canCommit" @click="emit('commit', clonePlainData(items))">Retry confirmation</UButton>
        <UButton v-else-if="!props.conflict" size="xs" color="error" variant="outline" @click="emit('save-review', clonePlainData(items))">Retry save</UButton>
      </div>

      <div class="flex w-full items-center justify-between gap-3">
        <div class="flex items-center gap-2">
          <p v-if="step === 'review' && excludedCount > 0" class="text-xs text-muted">
            {{ excludedCount }} {{ excludedCount === 1 ? 'item is' : 'items are' }} excluded.
          </p>
        </div>

        <div class="flex items-center gap-2">
          <UButton variant="ghost" color="neutral" size="sm" @click="closeRequested">Cancel</UButton>
          <AppButton
            v-if="step === 'share' && props.draft.state !== 'processing'"
            tone="primary"
            size="sm"
            :disabled="!birthDateValid || birthDateSaving || (sourceKind === 'life_setup_text' ? !typedText.trim() : !recorder.take.value)"
            :loading="props.processing || birthDateSaving"
            @click="createDraft"
          >
            Create draft
          </AppButton>
          <AppButton
            v-else-if="step !== 'share' && props.draft.state !== 'processing'"
            tone="primary"
            size="sm"
            :disabled="!canCommit"
            :loading="props.committing"
            @click="emit('commit', clonePlainData(items))"
          >
            Add {{ selectedCount }} {{ selectedCount === 1 ? 'item' : 'items' }} to My Story
          </AppButton>
        </div>
      </div>
    </footer>

    <!-- Dialogs -->
    <UModal v-model:open="exitChoiceOpen" title="Leave Life Setup?" :description="exitDescription">
      <template #footer><div class="flex w-full flex-wrap justify-end gap-2"><AppButton tone="secondary" @click="exitChoiceOpen = false">Keep editing</AppButton><AppButton tone="danger" @click="discardConfirmOpen = true">Discard draft</AppButton><AppButton tone="primary" @click="saveAndClose">Save for later</AppButton></div></template>
    </UModal>
    <MobileConfirmDialog v-model:open="discardConfirmOpen" title="Discard this draft?" description="Your proposals and saved text will be removed. Nothing already in My Story will be changed." confirm-label="Discard draft" :loading="false" @confirm="discardRequested" />
    <MobileConfirmDialog v-model:open="replaceConfirmOpen" title="Replace these proposals?" description="Changing what you shared will replace this review and use another processing attempt." confirm-label="Replace and edit" :loading="false" @confirm="replaceConfirmOpen = false; emit('replace-source', clonePlainData(items))" />
    <UModal :open="!!pendingKindChange" title="Change to a memory?" description="Phase-only end details will be removed.">
      <template #footer><div class="flex w-full justify-end gap-2"><AppButton tone="secondary" @click="pendingKindChange = null">Keep phase</AppButton><AppButton v-if="pendingKindChange" tone="primary" @click="applyKind(items.find((item) => item.id === pendingKindChange!.id)!, pendingKindChange.kind)">Change to memory</AppButton></div></template>
    </UModal>
  </div>
</template>
