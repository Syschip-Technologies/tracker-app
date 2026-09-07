<script setup lang="ts">
import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  STORY_INGESTION_BLOCKING_ISSUES,
  STORY_INGESTION_TEXT_MAX_LENGTH,
  clonePlainData,
  storyIngestionItemDedupeKey,
  type StoryIngestionDraftV1,
  type StoryIngestionIssueCode,
  type StoryIngestionItem,
  type StoryIngestionSourceKind
} from '~~/lib/domain/storyIngestion';
import { formatStoryDateInput, projectStoryDate, storyDatePossibleBounds, storyDateValueFromProjection } from '~~/lib/domain/storyDates';
import { evaluateStoryPhaseRules, type StoryPhaseDraft } from '~~/lib/domain/storyPhaseRules';
import type { LifeSetupRecordingTake } from '~/composables/useLifeSetupRecorder';

const props = defineProps<{
  draft: StoryIngestionDraftV1;
  categories: StoryCategory[];
  phases: StoryPhase[];
  events: StoryEvent[];
  processing: boolean;
  committing: boolean;
  saving: boolean;
  conflict: boolean;
  problemItemIds?: string[];
  error?: string | null;
  mobile?: boolean;
}>();
const sourceKind = defineModel<StoryIngestionSourceKind>('sourceKind', { required: true });
const typedText = defineModel<string>('typedText', { required: true });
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
}>();

const recorder = useLifeSetupRecorder();
const items = ref<StoryIngestionItem[]>(clonePlainData(props.draft.items));
const editingId = ref<string | null>(null);
const exitChoiceOpen = ref(false);
const discardConfirmOpen = ref(false);
const replaceConfirmOpen = ref(false);
const pendingKindChange = ref<{ id: string; kind: 'phase' | 'memory' } | null>(null);
let applyingServerDraft = false;

watch([() => props.draft.state, () => props.conflict], ([state, conflict], [previousState, previousConflict]) => {
  const enteredReview = state === 'review' && previousState !== 'review';
  const reloadedConflict = previousConflict && !conflict;
  if (!enteredReview && !reloadedConflict) return;
  applyingServerDraft = true;
  items.value = clonePlainData(props.draft.items);
  queueMicrotask(() => { applyingServerDraft = false; });
});
watch(() => props.draft.items.length, (newLen, oldLen) => {
  if (newLen > oldLen && props.draft.state === 'review') {
    const currentMap = new Map(items.value.map((i) => [i.id, i]));
    const updatedItems = props.draft.items.map((serverItem) => {
      const local = currentMap.get(serverItem.id);
      return local ? local : clonePlainData(serverItem);
    });
    items.value = updatedItems;
    const newItem = props.draft.items.find((i) => !currentMap.has(i.id));
    if (newItem) editingId.value = newItem.id;
  }
});
watch(items, (next) => {
  if (applyingServerDraft || props.draft.state !== 'review') return;
  if (next.some((item) => refreshIssues(item))) return;
  emit('save-review', clonePlainData(next));
}, { deep: true });

const step = computed(() => props.draft.state === 'review' || props.draft.state === 'committed' ? 'review' : 'share');
const selectedCount = computed(() => items.value.filter((item) => item.included).length);
const excludedCount = computed(() => items.value.length - selectedCount.value);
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
const phaseConflictIds = computed(() => new Set(selectedPhaseDrafts.value.filter((candidate) => evaluateStoryPhaseRules({
  phases: [...props.phases, ...selectedPhaseDrafts.value],
  phaseId: candidate.id,
  draft: candidate,
  todayDate: todayKey()
}).blockingMessage).map((candidate) => candidate.id)));
const selectedHaveIssues = computed(() => items.value.some((item) => item.included && (
  item.issues.some((issue) => STORY_INGESTION_BLOCKING_ISSUES.has(issue)) || phaseConflictIds.value.has(item.canonicalId)
)));
const canCommit = computed(() => selectedCount.value > 0 && !selectedHaveIssues.value && !props.saving && !props.processing && !props.committing && !props.conflict && !props.error);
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
  const retained: StoryIngestionIssueCode[] = [];
  if (!item.title.trim()) retained.push('invalid_title');
  if ((item.description?.length ?? 0) > 2000) retained.push('invalid_description');
  if (item.categoryId && !props.categories.some((category) => category.id === item.categoryId && category.enabled)) retained.push('invalid_category');
  if (item.kind === 'memory' && !item.eventDate) retained.push('unknown_date');
  if (item.kind === 'phase' && !item.startDate) retained.push('unknown_date');
  if (item.kind === 'phase' && (!item.phaseEndState || item.phaseEndState === 'unknown')) retained.push('unknown_phase_end');
  if (item.kind === 'phase' && item.phaseEndState === 'ended' && !item.endDate) retained.push('unknown_date');
  if (item.kind === 'phase' && item.startDate && item.endDate) {
    const start = storyDatePossibleBounds(projectStoryDate(item.startDate, 'start'), item.startDate.precision);
    const end = storyDatePossibleBounds(projectStoryDate(item.endDate, 'end'), item.endDate.precision);
    if (end.latest < start.earliest) retained.push('contradictory_dates');
  }
  const primaryDate = item.kind === 'memory' ? item.eventDate : item.startDate;
  if (primaryDate && storyDatePossibleBounds(projectStoryDate(primaryDate, 'start'), primaryDate.precision).earliest > todayKey()) retained.push('future_date');
  const dedupeKey = storyIngestionItemDedupeKey(item);
  if (item.included && items.value.some((candidate) => candidate.id !== item.id && candidate.included && storyIngestionItemDedupeKey(candidate) === dedupeKey)) {
    retained.push('duplicate_candidate');
  }
  const normalizedTitle = item.title.trim().toLocaleLowerCase();
  const possibleExisting = item.kind === 'memory'
    ? !!item.eventDate && props.events.some((event) => event.title.trim().toLocaleLowerCase() === normalizedTitle
      && storyDateValueFromProjection(event.eventDate, event.eventDatePrecision) === item.eventDate!.value)
    : !!item.startDate && props.phases.some((phase) => phase.title.trim().toLocaleLowerCase() === normalizedTitle
      && storyDateValueFromProjection(phase.startDate, phase.startDatePrecision) === item.startDate!.value);
  if (possibleExisting) retained.push('possible_existing_duplicate');
  if (item.issues.includes('relative_date_needs_context') && !item.eventDate && !item.startDate) {
    retained.push('relative_date_needs_context');
  }
  const next = [...new Set(retained)];
  if (JSON.stringify(next) === JSON.stringify(item.issues)) return false;
  item.issues = next;
  return true;
}

async function createDraft() {
  emit('process', sourceKind.value === 'life_setup_audio' ? recorder.take.value : null);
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
  <div class="flex h-full min-h-0 flex-col bg-default ph-no-capture" data-private="life-setup">
    <header class="shrink-0 border-b border-default px-4 py-3 sm:px-6" :class="props.mobile ? 'pt-[max(12px,var(--native-safe-area-top,0px))]' : ''">
      <div class="grid grid-cols-[minmax(44px,1fr)_auto_minmax(44px,1fr)] items-center gap-3">
        <div />
        <div class="text-center">
          <h2 class="font-display text-lg font-semibold text-highlighted">Life Setup</h2>
          <div class="mt-1 flex justify-center gap-3 text-xs font-semibold" aria-label="Setup progress">
            <span :class="step === 'share' ? 'text-primary' : 'text-muted'">Share</span>
            <span aria-hidden="true" class="text-dimmed">→</span>
            <span :class="step === 'review' ? 'text-primary' : 'text-muted'">Review</span>
          </div>
        </div>
        <UButton class="justify-self-end" icon="i-lucide-x" color="neutral" variant="ghost" aria-label="Close Life Setup" :disabled="props.committing" @click="closeRequested" />
      </div>
    </header>

    <main class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-4 py-5 sm:px-6">
      <div v-if="props.processing || props.draft.state === 'processing'" class="flex min-h-72 flex-col items-center justify-center gap-4 text-center" aria-live="polite">
        <UIcon name="i-lucide-loader-circle" class="size-6 animate-spin motion-reduce:animate-none text-primary" />
        <div><h3 class="font-display text-xl font-semibold">{{ sourceKind === 'life_setup_audio' ? 'Uploading recording…' : 'Preparing your draft…' }}</h3><p v-if="sourceKind === 'life_setup_audio'" class="mt-2 text-sm text-muted">Preparing your draft…</p></div>
      </div>

      <div v-else-if="step === 'share'" class="mx-auto max-w-2xl space-y-5">
        <div><h3 class="font-display text-2xl font-semibold text-highlighted">Tell us a few chapters of your life</h3><p class="mt-2 text-sm leading-relaxed text-muted">A few memories are enough. Years or months are fine—you don't need exact dates.</p></div>
        <MobileSegmentedControl v-if="props.mobile" v-model="sourceKind" :items="[{ label: 'Write', value: 'life_setup_text' }, { label: 'Record', value: 'life_setup_audio' }]" aria-label="How to share" block compact />
        <div v-else class="inline-flex rounded-lg bg-elevated p-1" role="radiogroup" aria-label="How to share">
          <UButton v-for="choice in [{ label: 'Write', value: 'life_setup_text' }, { label: 'Record', value: 'life_setup_audio' }]" :key="choice.value" type="button" :variant="sourceKind === choice.value ? 'solid' : 'ghost'" :color="sourceKind === choice.value ? 'primary' : 'neutral'" role="radio" :aria-checked="sourceKind === choice.value" @click="sourceKind = choice.value as StoryIngestionSourceKind">{{ choice.label }}</UButton>
        </div>
        <UAlert color="neutral" variant="soft" description="Places you've lived; school or work; people and family, if you want; big changes and memorable moments. Skip anything you'd rather keep private." />
        <div v-if="sourceKind === 'life_setup_text'" class="space-y-1">
          <UTextarea v-model="typedText" :maxlength="STORY_INGESTION_TEXT_MAX_LENGTH" :rows="8" autoresize class="w-full ph-no-capture" placeholder="For example: I lived in Leeds from 2012 to 2016, started at Acme in 2017, and moved to Bristol in September 2020." aria-label="Memories and periods from your life" />
          <p v-if="nearTextLimit" class="text-right text-xs text-muted">{{ typedText.length.toLocaleString() }} / {{ STORY_INGESTION_TEXT_MAX_LENGTH.toLocaleString() }}</p>
        </div>
        <div v-else class="rounded-lg border border-default bg-elevated/40 p-4 text-center">
          <p class="font-display text-2xl font-semibold tabular-nums">{{ Math.floor(recorder.elapsedMs.value / 60000) }}:{{ String(Math.floor((recorder.elapsedMs.value % 60000) / 1000)).padStart(2, '0') }}</p>
          <p class="mt-1 text-xs text-muted">5 minute limit</p>
          <div class="mt-4 flex flex-wrap justify-center gap-2">
            <UButton v-if="recorder.status.value === 'idle'" icon="i-lucide-mic" @click="recorder.start">Record</UButton>
            <UButton v-if="recorder.status.value === 'recording' || recorder.status.value === 'paused'" icon="i-lucide-square" color="error" @click="recorder.stop">Stop</UButton>
            <UButton v-if="recorder.status.value === 'recording' && recorder.pauseSupported.value" color="neutral" variant="outline" @click="recorder.pause">Pause</UButton>
            <UButton v-if="recorder.status.value === 'paused'" color="neutral" variant="outline" @click="recorder.resume">Resume</UButton>
            <UButton v-if="recorder.take.value" color="neutral" variant="outline" @click="recorder.start">Record again</UButton>
          </div>
          <audio v-if="recorder.take.value" class="mt-4 w-full" :src="recorder.take.value.playbackUrl" controls preload="metadata" />
          <p v-if="recorder.error.value" class="mt-3 text-sm text-error" aria-live="polite">{{ recorder.error.value }}</p>
        </div>
        <p class="text-sm leading-relaxed text-muted">Google Gemini processes what you share to suggest entries. Nothing is added until you confirm. We don't save the recording on our servers. <NuxtLink to="/privacy#life-setup" class="font-semibold text-primary underline">Privacy details</NuxtLink></p>
      </div>

      <div v-else class="mx-auto max-w-2xl space-y-4">
        <div class="flex flex-wrap items-start justify-between gap-3"><div><h3 class="font-display text-2xl font-semibold text-highlighted">Review your story</h3><p class="mt-2 text-sm text-muted">Check the dates and choose what to add. You can add photos and more detail later.</p></div><UButton color="neutral" variant="ghost" size="sm" icon="i-lucide-arrow-left" @click="replaceConfirmOpen = true">Edit what I shared</UButton></div>
        <UAlert v-if="props.draft.issues.length" color="warning" variant="soft" :description="props.draft.issues.map((issue) => issueLabels[issue]).join(' ')" />
        <UAlert v-if="props.conflict" color="warning" variant="soft" title="This draft changed elsewhere" description="Your local edits are preserved. Reload the latest draft before continuing.">
          <template #actions><UButton size="xs" color="warning" variant="outline" @click="emit('reload')">Reload latest</UButton></template>
        </UAlert>
        <p class="text-sm font-semibold">{{ selectedCount }} selected</p>
        <div class="space-y-2">
          <article v-for="item in sortedItems" :key="item.id" class="rounded-lg border border-default bg-elevated/30 p-3" :aria-describedby="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id) ? `issues-${item.id}` : undefined">
            <div class="flex min-w-0 items-start gap-3">
              <UCheckbox v-model="item.included" class="mt-1 shrink-0" :aria-label="`Include ${item.title || 'untitled item'}`" />
              <div class="min-w-0 flex-1"><h4 class="break-words font-semibold leading-snug">{{ item.title || 'Untitled proposal' }}</h4><p class="mt-1 text-xs text-muted"><span class="font-semibold">{{ item.kind === 'phase' ? 'Phase' : 'Memory' }}</span> · {{ itemDateLabel(item) }}</p><p v-if="sourceKind === 'life_setup_audio' && item.sourceReference?.audioTimestampMs != null" class="mt-2 text-xs text-muted">Source at {{ Math.floor(item.sourceReference.audioTimestampMs / 60000) }}:{{ String(Math.floor((item.sourceReference.audioTimestampMs % 60000) / 1000)).padStart(2, '0') }}</p><blockquote v-if="item.sourceReference?.excerpt" class="mt-2 border-l-2 border-default pl-2 text-xs italic text-muted">{{ item.sourceReference.excerpt }}</blockquote><ul v-if="item.issues.length || phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id)" :id="`issues-${item.id}`" class="mt-2 space-y-1 text-xs text-warning"><li v-for="issue in item.issues" :key="issue">{{ issueLabels[issue] }}</li><li v-if="phaseConflictIds.has(item.canonicalId) || props.problemItemIds?.includes(item.id)">This conflicts with selected or existing Story items.</li></ul></div>
              <UButton size="xs" color="neutral" variant="ghost" class="shrink-0" @click="editingId = editingId === item.id ? null : item.id">{{ editingId === item.id ? 'Done' : 'Edit' }}</UButton>
            </div>
            <div v-if="editingId === item.id" class="mt-4 space-y-4 border-t border-default pt-4" @input="refreshIssues(item)" @change="refreshIssues(item)">
              <UFormField label="Title"><UInput v-model="item.title" maxlength="120" class="w-full ph-no-capture" /></UFormField>
              <UFormField label="Kind"><div class="flex gap-2"><UButton type="button" size="sm" :variant="item.kind === 'memory' ? 'solid' : 'outline'" @click="requestKind(item, 'memory')">Memory</UButton><UButton type="button" size="sm" :variant="item.kind === 'phase' ? 'solid' : 'outline'" @click="requestKind(item, 'phase')">Phase</UButton></div></UFormField>
              <StorySetupDateField v-if="item.kind === 'memory'" v-model="item.eventDate" label="Date" />
              <template v-else>
                <StorySetupDateField v-model="item.startDate" label="Start date" />
                <UFormField label="Phase end"><USelect v-model="item.phaseEndState" :items="[{ label: 'Ongoing', value: 'ongoing' }, { label: 'Ended', value: 'ended' }, { label: 'Not sure', value: 'unknown' }]" value-key="value" label-key="label" class="w-full" /></UFormField>
                <StorySetupDateField v-if="item.phaseEndState === 'ended'" v-model="item.endDate" label="End date" />
              </template>
              <UFormField label="Category"><USelect v-model="item.categoryId" :items="categoryOptions" value-key="value" label-key="label" class="w-full" /></UFormField>
              <UFormField label="Description"><UTextarea v-model="item.description" maxlength="2000" :rows="3" autoresize class="w-full ph-no-capture" /></UFormField>
            </div>
          </article>
        </div>
        <div class="flex flex-wrap items-center justify-center gap-2 pt-2">
          <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" :disabled="items.length >= 40 || props.saving || props.committing" @click="emit('add-item', 'memory')">Add memory</UButton>
          <UButton color="neutral" variant="outline" size="sm" icon="i-lucide-plus" :disabled="items.length >= 40 || props.saving || props.committing" @click="emit('add-item', 'phase')">Add phase</UButton>
        </div>
      </div>
      <div v-if="props.error" class="mx-auto mt-4 flex max-w-2xl flex-wrap items-center gap-2 text-sm text-error" aria-live="assertive"><p class="flex-1">{{ props.error }}</p><UButton v-if="step === 'review' && !props.conflict" size="xs" color="error" variant="outline" @click="emit('save-review', clonePlainData(items))">Retry save</UButton></div>
    </main>

    <footer class="mobile-surface-footer shrink-0 border-t border-default bg-default px-4 py-3 pb-[max(12px,var(--native-safe-area-bottom,0px))] sm:px-6">
      <div class="mx-auto flex max-w-2xl flex-wrap items-center justify-between gap-3">
        <p v-if="step === 'review' && excludedCount" class="text-xs text-muted">{{ excludedCount }} {{ excludedCount === 1 ? 'item' : 'items' }} excluded; {{ excludedCount === 1 ? 'this' : 'these' }} won't be added</p><span v-else />
        <UButton v-if="step === 'share'" :disabled="sourceKind === 'life_setup_text' ? !typedText.trim() : !recorder.take.value" :loading="props.processing" @click="createDraft">Create draft</UButton>
        <UButton v-else :disabled="!canCommit" :loading="props.committing" @click="emit('commit', clonePlainData(items))">Add {{ selectedCount }} {{ selectedCount === 1 ? 'item' : 'items' }} to My Story</UButton>
      </div>
    </footer>

    <UModal v-model:open="exitChoiceOpen" title="Leave Life Setup?" :description="exitDescription">
      <template #footer><div class="flex w-full flex-wrap justify-end gap-2"><UButton color="neutral" variant="ghost" @click="exitChoiceOpen = false">Keep editing</UButton><UButton color="error" variant="outline" @click="discardConfirmOpen = true">Discard draft</UButton><UButton @click="saveAndClose">Save for later</UButton></div></template>
    </UModal>
    <MobileConfirmDialog v-model:open="discardConfirmOpen" title="Discard this draft?" description="Your proposals and saved text will be removed. Nothing already in My Story will be changed." confirm-label="Discard draft" :loading="false" @confirm="discardRequested" />
    <MobileConfirmDialog v-model:open="replaceConfirmOpen" title="Replace these proposals?" description="Changing what you shared will replace this review and use another processing attempt." confirm-label="Replace and edit" :loading="false" @confirm="replaceConfirmOpen = false; emit('replace-source', clonePlainData(items))" />
    <UModal :open="!!pendingKindChange" title="Change to a memory?" description="Phase-only end details will be removed.">
      <template #footer><div class="flex w-full justify-end gap-2"><UButton color="neutral" variant="ghost" @click="pendingKindChange = null">Keep phase</UButton><UButton v-if="pendingKindChange" @click="applyKind(items.find((item) => item.id === pendingKindChange!.id)!, pendingKindChange.kind)">Change to memory</UButton></div></template>
    </UModal>
  </div>
</template>
