import type { StoryCategory, StoryEvent, StoryPhase } from '~~/lib/domain/story';
import {
  STORY_INGESTION_BLOCKING_ISSUES,
  clonePlainData,
  deriveItemSemanticIssues,
  hasBlockingStoryIngestionIssues,
  type StoryIngestionIssueCode,
  type StoryIngestionItem
} from '~~/lib/domain/storyIngestion';
import { projectStoryDate } from '~~/lib/domain/storyDates';
import {
  evaluateStoryPhaseDateRules,
  evaluateStoryPhaseRules,
  type StoryPhaseDraft
} from '~~/lib/domain/storyPhaseRules';

export type LifeSetupReviewValidationContext = {
  categories: StoryCategory[];
  phases: StoryPhase[];
  events: StoryEvent[];
  currentDay: string;
};

function selectedPhaseDrafts(items: StoryIngestionItem[], currentDay: string): StoryPhaseDraft[] {
  return items.flatMap((item) => {
    if (!item.included || item.kind !== 'phase' || !item.startDate
      || !item.phaseEndState || item.phaseEndState === 'unknown'
      || (item.phaseEndState === 'ended' && !item.endDate)) return [];
    return [{
      id: item.canonicalId,
      startDate: projectStoryDate(item.startDate, 'start'),
      startDatePrecision: item.startDate.precision,
      endDate: item.phaseEndState === 'ended' && item.endDate
        ? projectStoryDate(item.endDate, 'end', currentDay)
        : null,
      endDatePrecision: item.phaseEndState === 'ended' ? item.endDate?.precision ?? null : null
    }];
  });
}

export function lifeSetupPhaseConflictIds(
  items: StoryIngestionItem[],
  phases: StoryPhase[],
  currentDay: string
) {
  const drafts = selectedPhaseDrafts(items, currentDay);
  return new Set(drafts.filter((candidate) => {
    if (evaluateStoryPhaseDateRules(candidate, currentDay).blockingMessage) return false;
    return !!evaluateStoryPhaseRules({
      phases: [...phases, ...drafts],
      phaseId: candidate.id,
      draft: candidate,
      todayDate: currentDay
    }).blockingMessage;
  }).map((candidate) => candidate.id).filter((id): id is string => typeof id === 'string'));
}

export function evaluateLifeSetupReviewItems(
  items: StoryIngestionItem[],
  context: LifeSetupReviewValidationContext
) {
  const phaseConflictIds = lifeSetupPhaseConflictIds(items, context.phases, context.currentDay);
  const enabledCategoryIds = new Set(context.categories
    .filter((category) => category.enabled)
    .map((category) => category.id));
  return items.map((item) => ({
    ...item,
    issues: deriveItemSemanticIssues({
      item,
      allDraftItems: items,
      enabledCategoryIds,
      currentDay: context.currentDay,
      existingPhases: context.phases,
      existingEvents: context.events,
      phaseConflictIds
    })
  }));
}

const blocksAutomaticSelection = (issue: StoryIngestionIssueCode) => (
  STORY_INGESTION_BLOCKING_ISSUES.has(issue) || issue === 'possible_existing_duplicate'
);

export function prospectiveLifeSetupInclusionIssues(args: {
  items: StoryIngestionItem[];
  itemId: string;
  context: LifeSetupReviewValidationContext;
}) {
  const target = args.items.find((item) => item.id === args.itemId);
  if (!target || target.included) return [];
  const evaluated = evaluateLifeSetupReviewItems(args.items.map((item) => (
    item.id === args.itemId ? { ...item, included: true } : item
  )), args.context);
  const issues = new Set(evaluated.find((item) => item.id === args.itemId)?.issues.filter(blocksAutomaticSelection));
  // A new exact boundary can invalidate a neighbour's boundary window even
  // when the proposed phase's own window remains within the limit.
  const before = new Map(evaluateLifeSetupReviewItems(args.items, args.context)
    .map((item) => [item.id, new Set(item.issues)]));
  for (const item of evaluated) {
    if (!item.included || item.id === args.itemId) continue;
    for (const issue of item.issues) {
      if (STORY_INGESTION_BLOCKING_ISSUES.has(issue) && !before.get(item.id)?.has(issue)) issues.add(issue);
    }
  }
  return [...issues];
}

export function applyLifeSetupReviewItemEdit(args: {
  items: StoryIngestionItem[];
  editedItem: StoryIngestionItem;
  context: LifeSetupReviewValidationContext;
}) {
  const previous = args.items.find((item) => item.id === args.editedItem.id);
  if (!previous) return { items: args.items, automaticSelectionIssues: [] as StoryIngestionIssueCode[] };
  const replaced = args.items.map((item) => (
    item.id === args.editedItem.id ? clonePlainData(args.editedItem) : clonePlainData(item)
  ));
  const evaluated = evaluateLifeSetupReviewItems(replaced, args.context);
  const edited = evaluated.find((item) => item.id === args.editedItem.id)!;
  if (!hasBlockingStoryIngestionIssues(previous)
    || edited.included
    || hasBlockingStoryIngestionIssues(edited)
    || edited.issues.includes('possible_existing_duplicate')) {
    return { items: evaluated, automaticSelectionIssues: [] as StoryIngestionIssueCode[] };
  }

  const automaticSelectionIssues = prospectiveLifeSetupInclusionIssues({
    items: evaluated,
    itemId: edited.id,
    context: args.context
  });
  if (automaticSelectionIssues.length) return { items: evaluated, automaticSelectionIssues };
  return {
    items: evaluateLifeSetupReviewItems(evaluated.map((item) => (
      item.id === edited.id ? { ...item, included: true } : item
    )), args.context),
    automaticSelectionIssues: [] as StoryIngestionIssueCode[]
  };
}

function sameReviewInputs(left: StoryIngestionItem, right: StoryIngestionItem) {
  const sameDate = (a: StoryIngestionItem['eventDate'], b: StoryIngestionItem['eventDate']) =>
    a?.value === b?.value && a?.precision === b?.precision;
  return left.id === right.id
    && left.canonicalId === right.canonicalId
    && left.creationOperationId === right.creationOperationId
    && left.kind === right.kind
    && left.title === right.title
    && left.description === right.description
    && left.categoryId === right.categoryId
    && left.included === right.included
    && sameDate(left.eventDate, right.eventDate)
    && sameDate(left.startDate, right.startDate)
    && sameDate(left.endDate, right.endDate)
    && left.phaseEndState === right.phaseEndState;
}

export function sameLifeSetupReviewInputs(left: StoryIngestionItem[], right: StoryIngestionItem[]) {
  if (left.length !== right.length) return false;
  const rightById = new Map(right.map((item) => [item.id, item]));
  return left.every((item) => {
    const match = rightById.get(item.id);
    return !!match && sameReviewInputs(item, match);
  });
}

export function reconcileLifeSetupReviewItems(args: {
  localItems: StoryIngestionItem[];
  serverItems: StoryIngestionItem[];
  knownItemIds: ReadonlySet<string>;
  replaceAll: boolean;
}) {
  if (args.replaceAll) return { items: clonePlainData(args.serverItems), newItemId: null };
  const localById = new Map(args.localItems.map((item) => [item.id, item]));
  const newItem = args.serverItems.find((item) => !args.knownItemIds.has(item.id));
  // A save response may be older than the current checkbox/edit state.
  const serverIssuesMatchLocalInputs = sameLifeSetupReviewInputs(args.localItems, args.serverItems);
  return {
    items: args.serverItems.flatMap((serverItem) => {
      const local = localById.get(serverItem.id);
      return local
        ? [{
            ...local,
            issues: serverIssuesMatchLocalInputs ? clonePlainData(serverItem.issues) : local.issues
          }]
        : args.knownItemIds.has(serverItem.id)
          ? []
          : [clonePlainData(serverItem)];
    }),
    newItemId: newItem?.id ?? null
  };
}
