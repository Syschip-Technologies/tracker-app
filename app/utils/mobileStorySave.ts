import type { MobileStoryEditorSave } from '~/types/mobileStory';

export function buildMobileStoryMutation(payload: MobileStoryEditorSave) {
  const common = {
    title: payload.values.title,
    categoryId: payload.values.categoryId,
    colorKey: payload.values.colorKey,
    description: payload.values.description
  };

  if (payload.kind === 'memory') {
    if (!payload.values.eventDate) throw new Error('Choose a date for this memory.');
    if (!payload.values.eventDatePrecision) throw new Error('Choose how specific this memory date is.');
    return {
      kind: 'memory' as const,
      values: {
        ...common,
        eventDate: payload.values.eventDate,
        eventDatePrecision: payload.values.eventDatePrecision
      }
    };
  }

  if (!payload.values.startDate) throw new Error('Choose when this phase began.');
  if (!payload.values.startDatePrecision) throw new Error('Choose how specific this phase start is.');
  const endDate = payload.values.endDate ?? null;
  const endDatePrecision = payload.values.endDatePrecision ?? null;
  if (endDate && !endDatePrecision) throw new Error('Choose how specific this phase end is.');
  return {
    kind: 'phase' as const,
    values: {
      ...common,
      startDate: payload.values.startDate,
      startDatePrecision: payload.values.startDatePrecision,
      endDate,
      endDatePrecision: endDate ? endDatePrecision : null
    }
  };
}
