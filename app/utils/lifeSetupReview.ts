import { clonePlainData, type StoryIngestionItem } from '~~/lib/domain/storyIngestion';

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
