import { clonePlainData, type StoryIngestionItem } from '~~/lib/domain/storyIngestion';

export function reconcileLifeSetupReviewItems(args: {
  localItems: StoryIngestionItem[];
  serverItems: StoryIngestionItem[];
  knownItemIds: ReadonlySet<string>;
  replaceAll: boolean;
}) {
  if (args.replaceAll) return { items: clonePlainData(args.serverItems), newItemId: null };
  const localById = new Map(args.localItems.map((item) => [item.id, item]));
  const newItem = args.serverItems.find((item) => !args.knownItemIds.has(item.id));
  return {
    items: args.serverItems.flatMap((serverItem) => {
      const local = localById.get(serverItem.id);
      return local
        ? [{
            ...local,
            issues: clonePlainData(serverItem.issues),
            sourceReference: clonePlainData(serverItem.sourceReference)
          }]
        : args.knownItemIds.has(serverItem.id)
          ? []
          : [clonePlainData(serverItem)];
    }),
    newItemId: newItem?.id ?? null
  };
}
